const STOP_WORDS = new Set([
  "a", "ao", "as", "com", "da", "das", "de", "do", "dos", "e", "em",
  "fazer", "ir", "local", "locais", "lugar", "lugares", "na", "nas", "no",
  "nos", "o", "os", "para", "perto", "ponto", "pontos", "por", "pr", "que",
  "turismo", "visitar", "conhecer", "curitiba", "parana", "brasil", "barato",
  "barata", "baratos", "baratas", "restaurante", "restaurantes", "bar", "bares",
  "pub", "pubs", "balada", "baladas", "boate", "boates", "hotel", "hoteis",
  "hospedagem", "hospedagens", "hostel", "hostels", "pousada", "pousadas",
  "noite", "noturna", "noturnas", "noturnos", "casa", "casas", "club", "clubs"
]);

export const normalize = (value) => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("pt-BR")
  .replace(/[^\p{L}\p{N}]+/gu, " ")
  .trim();

function queryTokens(value) {
  return normalize(value).split(/\s+/).filter((token) => token && !STOP_WORDS.has(token));
}

function categoryIntent(query) {
  const normalized = normalize(query);
  if (/\b(club vibe|james bar|bwayne|danghai|verdant|santa marta|crossroads|live curitiba|rodeo country bar|tork n roll|stand by music|vox bar)\b/.test(normalized)) return "baladas";
  if (/\b(balada|baladas|boate|boates|nightclub|nightclubs|clubs?|casa noturna|casas noturnas)\b/.test(normalized)) return "baladas";
  if (/\b(restaurante|restaurantes|pizzaria|pizzarias|hamburgueria|hamburguerias|cafeteria|cafeterias|cafe|cafes)\b/.test(normalized)) return "restaurantes";
  if (/\b(bar|bares|pub|pubs|boteco|botecos)\b/.test(normalized)) return "bares";
  if (/\b(hotel|hoteis|hospedagem|hospedagens|hostel|hostels|pousada|pousadas)\b/.test(normalized)) return "hospedagens";
  if (/\b(parque|parques|bosque|bosques)\b/.test(normalized)) return "parques";
  if (/\b(museu|museus|memorial|memoriais)\b/.test(normalized)) return "museus";
  if (/\b(pontos?|pontos? turisticos?|atracoes?|o que fazer|turisticos?|turismo|visitar)\b/.test(normalized)) return "atracoes";
  return "";
}

function matchesIntent(place, intent) {
  const keywords = normalize([...(place.palavrasChave || []), ...(place.aliases || [])].join(" "));
  if (intent === "restaurantes") return place.categoria === "Restaurantes";
  if (intent === "bares") return place.categoria === "Bares";
  if (intent === "baladas") return place.categoria === "Baladas e casas noturnas";
  if (intent === "hospedagens") return place.categoria === "Hospedagens";
  if (intent === "parques") return /\b(parque|bosque)\b/.test(keywords);
  if (intent === "museus") return /\b(museu|memorial)\b/.test(keywords);
  if (intent === "atracoes") return place.tipo === "ponto-turistico";
  return true;
}

function matchesQuery(place, query) {
  const tokens = queryTokens(query);
  if (!tokens.length) return true;
  const searchable = normalize([
    place.nome,
    place.endereco,
    place.cidade,
    place.estado,
    place.pais,
    place.regiao,
    place.categoria,
    place.descricao,
    ...(place.aliases || []),
    ...(place.palavrasChave || [])
  ].join(" "));
  const searchableTokens = searchable.split(/\s+/);
  return tokens.every((queryToken) => searchableTokens.some((token) =>
    token.startsWith(queryToken) ||
    token === queryToken.replace(/s$/, "") ||
    queryToken === `${token}s`
  ));
}

function matchesNameOrAlias(place, query) {
  const tokens = queryTokens(query);
  const primaryTokens = normalize([place.nome, ...(place.aliases || [])].join(" ")).split(/\s+/);
  return tokens.length > 0 && tokens.every((queryToken) => primaryTokens.some((token) =>
    token.startsWith(queryToken) ||
    token === queryToken.replace(/s$/, "") ||
    queryToken === `${token}s`
  ));
}

function isBroadIntentQuery(query, intent) {
  const tokens = queryTokens(query);
  const locationTokens = new Set(["curitiba", "parana", "pr"]);
  const categoryTokens = intent === "restaurantes"
    ? new Set(["restaurante", "restaurantes", "pizzaria", "pizzarias", "hamburgueria", "hamburguerias", "cafeteria", "cafeterias", "cafe", "cafes"])
    : intent === "bares"
    ? new Set(["bar", "bares", "pub", "pubs", "boteco", "botecos"])
    : intent === "baladas"
    ? new Set(["balada", "baladas", "boate", "boates", "nightclub", "nightclubs", "club", "clubs", "casa", "casas", "noturna", "noturnas"])
    : intent === "hospedagens"
    ? new Set(["hotel", "hoteis", "hospedagem", "hospedagens", "hostel", "hostels", "pousada", "pousadas"])
    : intent === "parques"
    ? new Set(["parque", "parques", "bosque", "bosques"])
    : intent === "museus"
      ? new Set(["museu", "museus", "memorial", "memoriais"])
      : new Set(["turistico", "turisticos", "atracao", "atracoes"]);
  return intent === "atracoes" ||
    Boolean(intent) && tokens.every((token) => categoryTokens.has(token) || locationTokens.has(token));
}

export function filterPlaces(places, filters) {
  const intent = categoryIntent(filters.query);
  const broadIntent = isBroadIntentQuery(filters.query, intent);
  const isCityQuery = filters.query && places.some((place) =>
    normalize(filters.query) === normalize(place.cidade) ||
    normalize(filters.query) === normalize(place.estado) ||
    normalize(filters.query) === normalize(place.pais)
  );
  const directMatches = filters.query && !isCityQuery && !broadIntent
    ? places.filter((place) => matchesNameOrAlias(place, filters.query) && matchesIntent(place, intent))
    : [];
  const queryCandidates = directMatches.length ? directMatches : places;
  const matches = queryCandidates.filter((place) => {
    const queryMatch = !filters.query || matchesIntent(place, intent) && matchesQuery(place, filters.query);
    const categoryMatch = !filters.category ||
      filters.category === "Pontos turísticos" && place.tipo === "ponto-turistico" ||
      place.categoria === filters.category;
    const priceValue = Number(filters.price);
    const knownPrice = place.preco !== null && place.preco !== "" && Number.isFinite(Number(place.preco));
    const priceMatch = !filters.price || knownPrice && (
      priceValue === 1 ? place.preco <= 1 :
      priceValue === 2 ? place.preco === 2 :
      place.preco === 3
    );
    const hasRating = place.avaliacao !== null && place.avaliacao !== "" && Number.isFinite(Number(place.avaliacao));
    const ratingMatch = !filters.rating || hasRating && place.avaliacao >= Number(filters.rating);
    const districtMatch = !filters.district || normalize(place.distrito || "") === normalize(filters.district);
    const musicMatch = !filters.music || normalize([...(place.palavrasChave || []), place.descricao || ""].join(" ")).includes(normalize(filters.music));
    return queryMatch && categoryMatch && priceMatch && ratingMatch && districtMatch && musicMatch;
  });

  if (filters.sort === "rating") matches.sort((a, b) => (Number(b.avaliacao) || 0) - (Number(a.avaliacao) || 0) || a.nome.localeCompare(b.nome, "pt-BR"));
  if (filters.sort === "price") matches.sort((a, b) => (Number(a.preco) || 0) - (Number(b.preco) || 0) || (Number(b.avaliacao) || 0) - (Number(a.avaliacao) || 0));
  if (filters.sort === "name") matches.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  if (filters.sort === "featured") matches.sort((a, b) => Number(b.destaque) - Number(a.destaque) || (Number(b.avaliacao) || 0) - (Number(a.avaliacao) || 0));
  return matches;
}

export function getPlaceSuggestions(places, query, limit = 6) {
  if (normalize(query).length < 2) return [];
  return filterPlaces(places, {
    query,
    category: "",
    price: "",
    rating: "",
    district: "",
    music: "",
    sort: "featured"
  }).slice(0, limit);
}

export function priceLabel(price) {
  if (price === null || price === "" || !Number.isFinite(Number(price))) return "Informação não disponível";
  if (price === 0) return "Gratuito";
  if (price === 1) return "Até R$ 50";
  if (price === 2) return "R$ 51–150";
  return "Acima de R$ 150";
}
