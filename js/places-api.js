const OVERPASS_ENDPOINTS = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
];
const LIVE_CACHE_KEY = "vivalocal-live-places";
const CACHE_VERSION = "4";
const CACHE_TTL = 6 * 60 * 60 * 1000;
const CATEGORY_FILTERS = {
  Restaurantes: '["amenity"~"^(restaurant|cafe|fast_food)$"]',
  Bares: '["amenity"~"^(bar|pub)$"]',
  "Baladas e casas noturnas": '["amenity"="nightclub"]',
  Hospedagens: '["tourism"~"^(hotel|hostel|guest_house|motel|apartment)$"]'
};
const routeCache = new Map();
let nominatimQueue = Promise.resolve();
let lastNominatimRequestAt = 0;
const nominatimCache = new Map();
let overpassQueue = Promise.resolve();
let lastOverpassRequestAt = 0;
const overpassInFlight = new Map();
const normalize = (value) => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("pt-BR");

function findCachedResults(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(LIVE_CACHE_KEY) || "{}");
    const item = stored[key];
    return item && Date.now() - item.savedAt < CACHE_TTL ? item.places : null;
  } catch (error) {
    console.warn("O cache local de estabelecimentos não pôde ser lido.", error);
    return null;
  }
}

function saveCachedResults(key, places) {
  try {
    const stored = JSON.parse(localStorage.getItem(LIVE_CACHE_KEY) || "{}");
    stored[key] = { savedAt: Date.now(), places };
    localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify(stored));
  } catch (error) {
    console.warn("Não foi possível salvar o cache local de estabelecimentos.", error);
  }
}

function toPlace(element, category, nearby) {
  const tags = element.tags || {};
  const latitude = Number(element.lat ?? element.center?.lat);
  const longitude = Number(element.lon ?? element.center?.lon);
  if (!tags.name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const street = [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(", ");
  const neighborhood = tags["addr:suburb"] || tags["addr:neighbourhood"] || "";
  const city = tags["addr:city"] || "Curitiba";
  const address = [street, neighborhood, tags["addr:postcode"]].filter(Boolean).join(", ");
  const image = tags.image || (tags.wikimedia_commons
    ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(tags.wikimedia_commons.replace(/^File:/i, ""))}?width=1000`
    : "");
  const elementType = { node: "node", way: "way", relation: "relation" }[element.type];
  const categoryName = category === "Hospedagens" ? (tags.tourism || category) : category;
  const cuisineTerms = {
    italian: "italiana", japanese: "japonesa", brazilian: "brasileira",
    barbecue: "churrasco", steak_house: "churrascaria", pizza: "pizza",
    burger: "hambúrguer", chinese: "chinesa", french: "francesa",
    mexican: "mexicana", thai: "tailandesa", indian: "indiana",
    seafood: "frutos do mar", regional: "regional", vegan: "vegana",
    vegetarian: "vegetariana", coffee_shop: "cafeteria"
  };
  const cuisineSearchForms = {
    italian: "italiano italianos italianas",
    japanese: "japones japoneses japonesa japonesas",
    brazilian: "brasileiro brasileiros brasileiras",
    chinese: "chines chineses chinesas",
    french: "frances franceses francesas",
    mexican: "mexicano mexicanos mexicanas",
    thai: "tailandes tailandeses tailandesas",
    indian: "indiano indianos indianas"
  };
  const musicTerms = {
    electronic: "eletrônica", electronic_dance: "eletrônica", rock: "rock",
    jazz: "jazz", sertanejo: "sertanejo", country: "sertanejo",
    pop: "pop", alternative: "alternativa", live: "música ao vivo"
  };
  const cuisineKeyword = (tags.cuisine || "").split(";").map((term) => cuisineTerms[term.trim()] || term.trim()).filter(Boolean).join(" ");
  const cuisineSearchKeyword = (tags.cuisine || "").split(";").flatMap((term) => [
    cuisineTerms[term.trim()] || term.trim(),
    cuisineSearchForms[term.trim()] || ""
  ]).filter(Boolean).join(" ");
  const musicKeyword = (tags.music || "").split(";").map((term) => musicTerms[term.trim()] || term.trim()).filter(Boolean).join(" ");
  const descriptions = [
    tags.description,
    cuisineKeyword ? `Gastronomia: ${cuisineKeyword.replace(/ /g, ", ")}.` : "",
    musicKeyword ? `Música: ${musicKeyword.replace(/ /g, ", ")}.` : ""
  ].filter(Boolean);
  const liveMusic = tags.live_music && !/^(no|false|0)$/i.test(tags.live_music)
    ? "música ao vivo"
    : "";

  return {
    id: `osm-${element.type}-${element.id}`,
    nome: tags.name,
    categoria: category,
    tipo: category,
    aliases: [tags.alt_name, tags.official_name, tags.short_name, tags.brand].filter(Boolean),
    palavrasChave: [
      categoryName, cuisineSearchKeyword, musicKeyword, liveMusic,
      tags["addr:suburb"], tags["addr:neighbourhood"]
    ].filter(Boolean),
    descricao: descriptions.join(" ") || "Descrição não disponível no cadastro público do OpenStreetMap.",
    endereco: address || "Endereço não informado no cadastro público",
    cidade: city,
    estado: tags["addr:state"] || "PR",
    latitude,
    longitude,
    avaliacao: null,
    preco: null,
    horarioFuncionamento: tags.opening_hours || "",
    telefone: tags.phone || tags["contact:phone"] || "",
    site: tags.website || tags["contact:website"] || tags.url || "",
    imagens: image ? [image] : [],
    destaque: false,
    fonteDescricao: `https://www.openstreetmap.org/${elementType}/${element.id}`,
    fonteImagens: image ? (tags.wikimedia_commons ? `https://commons.wikimedia.org/wiki/${encodeURIComponent(tags.wikimedia_commons.replace(/^File:/i, ""))}` : image) : "",
    fonteDados: "OpenStreetMap contributors",
    dataConsulta: new Date().toISOString(),
    distrito: neighborhood,
    proximidade: nearby || null,
    osmType: elementType,
    osmId: element.id
  };
}

function buildQuery(category, center, radius, query = "") {
  const filter = CATEGORY_FILTERS[category];
  if (!filter) throw new RangeError(`Categoria sem consulta pública configurada: ${category}`);
  const scope = center
    ? `(around:${Math.round(radius)},${center.latitude},${center.longitude})`
    : "(area.city)";
  const area = center
    ? ""
    : 'area["name"="Curitiba"]["boundary"="administrative"]["admin_level"="8"]->.city;';
  const searchFilter = buildSearchFilter(category, query);
  return `[out:json][timeout:20];${area}nwr${scope}${filter}${searchFilter}["name"];out center tags 100;`;
}

function accentInsensitivePattern(value) {
  const accents = {
    a: "[aáàâãä]", c: "[cç]", e: "[eéèêë]", i: "[iíìîï]",
    o: "[oóòôõö]", u: "[uúùûü]"
  };
  return normalize(value).split("").map((character) => accents[character] || character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
}

function buildSearchFilter(category, query) {
  const normalized = normalize(query);
  if (!normalized) return "";
  const cuisineFilters = [
    { match: /\b(italian[oa]s?|italianas?)\b/, value: "italian" },
    { match: /\b(japones(?:es|as)?|japonesa|japones)\b/, value: "japanese" },
    { match: /\b(brasileir[oa]s?)\b/, value: "brazilian" },
    { match: /\b(chines(?:es|as)?|chinesa|chines)\b/, value: "chinese" },
    { match: /\b(frances(?:es|as)?|francesa|frances)\b/, value: "french" },
    { match: /\b(mexican[oa]s?)\b/, value: "mexican" },
    { match: /\b(tailandes(?:es|as)?|tailandesa)\b/, value: "thai" },
    { match: /\b(indian[oa]s?)\b/, value: "indian" },
    { match: /\b(pizza|pizzaria|pizzarias)\b/, value: "pizza" },
    { match: /\b(churrasco|churrascaria|churrascarias)\b/, value: "barbecue|steak_house" },
    { match: /\b(hamburguer|hamburgueria|hamburguerias)\b/, value: "burger" }
  ];
  if (category === "Restaurantes") {
    const cuisine = cuisineFilters.find((item) => item.match.test(normalized));
    if (cuisine) return `["cuisine"~"(${cuisine.value})",i]`;
  }
  if (category === "Baladas e casas noturnas" || category === "Bares") {
    const musicStyles = [
      { match: /\b(eletronica|eletronico)\b/, value: "electronic|electronic_dance" },
      { match: /\brock\b/, value: "rock" },
      { match: /\bjazz\b/, value: "jazz" },
      { match: /\bsertanejo\b/, value: "sertanejo|country" }
    ];
    const music = musicStyles.find((item) => item.match.test(normalized));
    if (music) return `["music"~"(${music.value})",i]`;
    if (/\b(musica ao vivo|ao vivo)\b/.test(normalized)) return '["live_music"~"^(yes|true|1)$",i]';
  }

  const categoryWords = new Set([
    "restaurante", "restaurantes", "pizzaria", "pizzarias", "hamburgueria",
    "hamburguerias", "cafeteria", "cafeterias", "cafe", "cafes", "bar",
    "bares", "pub", "pubs", "boteco", "botecos", "balada", "baladas",
    "boate", "boates", "nightclub", "nightclubs", "club", "clubs",
    "hotel", "hoteis", "hospedagem", "hospedagens", "hostel", "hostels",
    "pousada", "pousadas", "curitiba", "parana", "brasil", "pr", "com",
    "de", "do", "da", "dos", "das", "em", "no", "na", "e", "para",
    "barato", "barata", "baratos", "baratas", "econômico", "economico",
    "economica", "economicos", "economicas", "casas", "noturna", "noturnas",
    "noturno", "noturnos", "musica", "ao", "vivo"
  ]);
  const tokens = normalized.split(/\s+/).filter((token) => token && !categoryWords.has(token));
  if (!tokens.length) return "";
  const pattern = tokens.map(accentInsensitivePattern).join(".*");
  return `["name"~"${pattern}",i]`;
}

function buildNearbyQuery(center, radius) {
  const around = `(around:${Math.round(radius)},${center.latitude},${center.longitude})`;
  return `[out:json][timeout:20];(nwr${around}["amenity"~"^(restaurant|cafe|fast_food|bar|pub|nightclub)$"]["name"];nwr${around}["tourism"~"^(hotel|hostel|guest_house|motel|apartment|attraction|museum)$"]["name"];nwr${around}["leisure"="park"]["name"];);out center tags 100;`;
}

function categoryFromTags(tags) {
  if (tags.amenity === "restaurant" || tags.amenity === "cafe" || tags.amenity === "fast_food") return "Restaurantes";
  if (tags.amenity === "bar" || tags.amenity === "pub") return "Bares";
  if (tags.amenity === "nightclub") return "Baladas e casas noturnas";
  if (tags.tourism === "hotel" || tags.tourism === "hostel" || tags.tourism === "guest_house" ||
      tags.tourism === "motel" || tags.tourism === "apartment") return "Hospedagens";
  return "Pontos turísticos";
}

async function requestOverpassNow(query) {
  let lastError;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 16000);
    try {
      const url = new URL(endpoint);
      url.searchParams.set("data", query);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`OpenStreetMap respondeu com HTTP ${response.status}.`);
      const data = await response.json();
      if (!Array.isArray(data.elements)) throw new TypeError("A fonte de lugares retornou dados inválidos.");
      return {
        elements: data.elements,
        sourceTimestamp: data.osm3s?.timestamp_osm_base || ""
      };
    } catch (error) {
      lastError = error;
      if (error.name === "AbortError") console.warn("Uma instância Overpass excedeu o tempo limite.", endpoint);
    } finally {
      window.clearTimeout(timeout);
    }
  }
  throw lastError || new Error("As fontes públicas de lugares estão indisponíveis.");
}

function requestOverpass(query) {
  if (overpassInFlight.has(query)) return overpassInFlight.get(query);
  const request = overpassQueue.then(async () => {
    const delay = Math.max(0, 1000 - (Date.now() - lastOverpassRequestAt));
    if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
    lastOverpassRequestAt = Date.now();
    return requestOverpassNow(query);
  });
  overpassQueue = request.then(() => undefined, () => undefined);
  overpassInFlight.set(query, request);
  request.then(
    () => overpassInFlight.delete(query),
    () => overpassInFlight.delete(query)
  );
  return request;
}

export function searchNominatim(query, options = {}) {
  const params = {
    q: query,
    format: "jsonv2",
    addressdetails: "1",
    limit: String(options.limit || 8),
    "accept-language": "pt-BR",
    ...options
  };
  const cacheKey = new URLSearchParams(params).toString();
  if (nominatimCache.has(cacheKey)) return Promise.resolve(nominatimCache.get(cacheKey));
  const request = nominatimQueue.then(async () => {
    const delay = Math.max(0, 1100 - (Date.now() - lastNominatimRequestAt));
    if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams(params).toString();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    lastNominatimRequestAt = Date.now();
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`O serviço de localização respondeu com HTTP ${response.status}.`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new TypeError("O serviço de localização retornou uma resposta inválida.");
      const results = data.filter((place) =>
        place && typeof place.display_name === "string" &&
        Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lon))
      );
      nominatimCache.set(cacheKey, results);
      return results;
    } finally {
      window.clearTimeout(timeout);
    }
  });
  nominatimQueue = request.then(() => undefined, () => undefined);
  return request;
}

export function inferLiveCategory(query) {
  const normalized = normalize(query);
  const nightlifeNames = [
    "club vibe", "james bar", "bwayne", "danghai", "verdant", "santa marta",
    "crossroads", "live curitiba", "rodeo country bar", "tork n roll",
    "stand by music", "vox bar"
  ];
  if (nightlifeNames.some((name) => normalized.includes(name))) return "Baladas e casas noturnas";
  if (/\b(balada|baladas|boate|boates|nightclub|nightclubs|clubs?|casa noturna|casas noturnas)\b/.test(normalized)) return "Baladas e casas noturnas";
  if (/\b(restaurante|restaurantes|pizzaria|pizzarias|hamburgueria|hamburguerias|cafeteria|cafeterias|cafe|cafes)\b/.test(normalized)) return "Restaurantes";
  if (/\b(bar|bares|pub|pubs|boteco|botecos)\b/.test(normalized)) return "Bares";
  if (/\b(hotel|hoteis|hospedagem|hospedagens|hostel|hostels|pousada|pousadas)\b/.test(normalized)) return "Hospedagens";
  return "";
}

export async function fetchLiveCategory(category, options = {}) {
  const center = options.center;
  const radius = options.radius || 5000;
  const query = options.query || "";
  const key = center
    ? `${CACHE_VERSION}:${category}:${center.latitude.toFixed(3)},${center.longitude.toFixed(3)}:${radius}:${normalize(query)}`
    : `${CACHE_VERSION}:${category}:curitiba:${normalize(query)}`;
  const cached = findCachedResults(key);
  if (cached) return cached;

  const response = await requestOverpass(buildQuery(category, center, radius, query));
  const places = response.elements
    .map((element) => toPlace(element, category, center
      ? haversineDistance(center.latitude, center.longitude, Number(element.lat ?? element.center?.lat), Number(element.lon ?? element.center?.lon))
      : null))
    .filter(Boolean)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  for (const place of places) place.dataBaseFonte = response.sourceTimestamp;
  if (center) places.sort((a, b) => a.proximidade - b.proximidade);
  saveCachedResults(key, places);
  return places;
}

export async function fetchNearbyPlaces(center, radius = 5000) {
  const key = `${CACHE_VERSION}:nearby:${center.latitude.toFixed(3)},${center.longitude.toFixed(3)}:${radius}`;
  const cached = findCachedResults(key);
  if (cached) return cached;

  const response = await requestOverpass(buildNearbyQuery(center, radius));
  const places = response.elements
    .map((element) => {
      const tags = element.tags || {};
      const category = categoryFromTags(tags);
      const latitude = Number(element.lat ?? element.center?.lat);
      const longitude = Number(element.lon ?? element.center?.lon);
      return toPlace(element, category, haversineDistance(center.latitude, center.longitude, latitude, longitude));
    })
    .filter(Boolean)
    .sort((a, b) => a.proximidade - b.proximidade);
  for (const place of places) place.dataBaseFonte = response.sourceTimestamp;
  saveCachedResults(key, places);
  return places;
}

export async function geocodeAddress(query) {
  if (query.length > 120) throw new RangeError("O endereço deve ter até 120 caracteres.");
  const normalized = normalize(query);
  const searchQuery = normalized.includes("curitiba") || normalized.includes("parana")
    ? query
    : `${query}, Curitiba, Paraná, Brasil`;
  const [result] = await searchNominatim(searchQuery, { limit: "1", countrycodes: "br" });
  if (!result) return null;
  return { latitude: Number(result.lat), longitude: Number(result.lon), label: result.display_name };
}

export function haversineDistance(lat1, lon1, lat2, lon2) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const deltaLat = radians(lat2 - lat1);
  const deltaLon = radians(lon2 - lon1);
  const arc = Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

export async function fetchDrivingRoute(places) {
  if (places.length < 2) return null;
  const coordinates = places.map((place) => `${place.longitude},${place.latitude}`).join(";");
  const key = coordinates;
  if (routeCache.has(key)) return routeCache.get(key);
  const url = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`O serviço de rotas respondeu com HTTP ${response.status}.`);
    const result = await response.json();
    const route = result.code === "Ok" ? result.routes?.[0] : null;
    if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
      throw new Error("Não foi possível calcular uma rota entre essas paradas.");
    }
    const summary = {
      distanceKm: route.distance / 1000,
      durationMinutes: Math.round(route.duration / 60),
      geometry: route.geometry
    };
    routeCache.set(key, summary);
    return summary;
  } finally {
    window.clearTimeout(timeout);
  }
}
