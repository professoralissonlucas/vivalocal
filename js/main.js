import { filterPlaces, getPlaceSuggestions, priceLabel } from "./search.js";
import { createFavorites } from "./favorites.js";
import { createItinerary } from "./itinerary.js";
import {
  fetchDrivingRoute, fetchLiveCategory, fetchNearbyPlaces, geocodeAddress,
  haversineDistance, inferLiveCategory, searchNominatim
} from "./places-api.js";
import { renderDetailMap, renderItineraryMap, renderNearbyMap } from "./map.js";

const elements = {
  grid: document.getElementById("places-grid"),
  loading: document.getElementById("loading-state"),
  empty: document.getElementById("empty-results"),
  search: document.getElementById("search-input"),
  category: document.getElementById("category-filter"),
  district: document.getElementById("district-filter"),
  music: document.getElementById("music-filter"),
  price: document.getElementById("price-filter"),
  rating: document.getElementById("rating-filter"),
  sort: document.getElementById("sort-filter"),
  count: document.getElementById("results-count"),
  searchStatus: document.getElementById("search-status"),
  geoResultsSection: document.getElementById("geo-results-section"),
  geoResultsGrid: document.getElementById("geo-results-grid"),
  geoResultsCount: document.getElementById("geo-results-count"),
  nearbyLocation: document.getElementById("nearby-location-input"),
  nearbySearch: document.getElementById("nearby-search"),
  nearbyManual: document.getElementById("nearby-manual"),
  nearbyResultsSection: document.getElementById("nearby-results-section"),
  nearbyResultsGrid: document.getElementById("nearby-results-grid"),
  nearbyResultsCount: document.getElementById("nearby-results-count"),
  routeStatus: document.getElementById("itinerary-route-status"),
  favoritesGrid: document.getElementById("favorites-grid"),
  favoritesEmpty: document.getElementById("favorites-empty"),
  favoritesCount: document.getElementById("favorites-subcount"),
  favoriteCount: document.getElementById("favorite-count"),
  itineraryList: document.getElementById("itinerary-list"),
  itineraryEmpty: document.getElementById("itinerary-empty"),
  itineraryCount: document.getElementById("itinerary-count"),
  mapStopCount: document.getElementById("map-stop-count"),
  dialog: document.getElementById("detail-dialog"),
  detailContent: document.getElementById("detail-content"),
  toast: document.getElementById("toast")
};

const favorites = createFavorites();
const itinerary = createItinerary();
let places = [];
let staticPlaces = [];
let toastTimer;
let nearbyRequestId = 0;
let liveCategoryRequestId = 0;
let itineraryRouteRequestId = 0;
let routeTimer;
let itineraryRouteGeometry = null;
let worldwideResults = [];
let worldwideQuery = "";
let worldwideRequestId = 0;
const worldwideCache = new Map();
const normalizeQuery = (value) => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("pt-BR")
  .trim();

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2900);
}

function persistMessage(persisted) {
  if (!persisted) showToast("A alteração foi feita, mas o navegador não permitiu salvá-la.");
}

function locationLabel(place) {
  return `${place.cidade}, ${place.estado}`;
}

function safeExternalUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function photoMarkup(place, className = "place-image") {
  const image = safeExternalUrl(place.imagens?.[0] || "");
  return image
    ? `<img class="${className}" src="${escapeHtml(image)}" alt="${escapeHtml(place.nome)}" loading="lazy">`
    : `<div class="place-image-placeholder" role="img" aria-label="Fotografia não disponível"><i class="fa-solid fa-location-dot" aria-hidden="true"></i><span>Fotografia não disponível</span></div>`;
}

function cardMarkup(place) {
  const favorite = favorites.has(place.id);
  const ratingMarkup = place.avaliacao !== null && place.avaliacao !== ""
    ? `<span class="place-rating"><i class="fa-solid fa-star" aria-hidden="true"></i>${Number(place.avaliacao).toFixed(1)}</span>`
    : `<span class="place-rating no-rating">Sem avaliação</span>`;
  const detailMarkup = place.tipo === "ponto-turistico"
    ? `<a class="details-link" href="./pages/atracao.html?id=${encodeURIComponent(place.id)}">Ver detalhes <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>`
    : `<button class="details-link" type="button" data-detail="${escapeHtml(place.id)}">Ver detalhes <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>`;
  const distanceMarkup = Number.isFinite(place.proximidade)
    ? `<span class="distance-label">${(place.proximidade / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km</span>`
    : "";
  return `<article class="place-card">
    <div class="place-image-wrap">
      ${photoMarkup(place)}
      <span class="place-badge">${escapeHtml(place.categoria)}</span>
      <button class="favorite-button${favorite ? " is-favorite" : ""}" type="button" data-favorite="${escapeHtml(place.id)}" aria-label="${favorite ? "Remover" : "Adicionar"} ${escapeHtml(place.nome)} ${favorite ? "dos" : "aos"} favoritos" aria-pressed="${favorite}">
        <i class="${favorite ? "fa-solid" : "fa-regular"} fa-heart" aria-hidden="true"></i>
      </button>
    </div>
    <div class="place-body">
      <div class="place-meta"><span>${escapeHtml(place.categoria)}</span>${ratingMarkup}</div>
      <h3>${escapeHtml(place.nome)}</h3>
      <div class="place-location"><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ${escapeHtml(place.endereco)}, ${escapeHtml(locationLabel(place))}</div>
      <div class="place-footer"><span class="price-label">${escapeHtml(priceLabel(place.preco))}${distanceMarkup}</span>${detailMarkup}</div>
    </div>
  </article>`;
}

function filteredPlaces() {
  return filterPlaces(places, {
    query: elements.search.value,
    category: elements.category.value,
    price: elements.price.value,
    rating: elements.rating.value,
    district: elements.district.value,
    music: elements.music.value,
    sort: elements.sort.value
  });
}

function renderPlaces() {
  const results = filteredPlaces();
  elements.grid.innerHTML = results.map(cardMarkup).join("");
  elements.count.textContent = `${results.length} ${results.length === 1 ? "lugar encontrado" : "lugares encontrados"}`;
  const hasWorldwideMatches = worldwideResults.length > 0 &&
    normalizeQuery(elements.search.value) === normalizeQuery(worldwideQuery);
  elements.empty.hidden = results.length !== 0 || hasWorldwideMatches;
  elements.grid.hidden = results.length === 0;
}

function worldwideResultMarkup(place) {
  const name = place.name || place.display_name.split(",")[0];
  const category = [place.type, place.addresstype].filter(Boolean).join(" · ") || "Lugar";
  const osmTypes = { N: "node", W: "way", R: "relation" };
  const osmType = osmTypes[place.osm_type];
  const mapUrl = osmType && place.osm_id
    ? `https://www.openstreetmap.org/${osmType}/${encodeURIComponent(place.osm_id)}`
    : `https://www.openstreetmap.org/?mlat=${encodeURIComponent(place.lat)}&mlon=${encodeURIComponent(place.lon)}#map=15/${encodeURIComponent(place.lat)}/${encodeURIComponent(place.lon)}`;

  return `<article class="place-card geo-place-card">
    <div class="geo-place-visual" aria-hidden="true"><i class="fa-solid fa-location-dot"></i><span>OpenStreetMap</span></div>
    <div class="place-body">
      <div class="place-meta"><span>${escapeHtml(category)}</span><span class="place-rating geo-source-label">Busca mundial</span></div>
      <h3>${escapeHtml(name)}</h3>
      <p class="geo-place-address">${escapeHtml(place.display_name)}</p>
      <div class="place-footer"><span class="price-label">Dados geográficos</span><a class="details-link" href="${mapUrl}" target="_blank" rel="noopener noreferrer">Ver no mapa <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a></div>
    </div>
  </article>`;
}

function renderWorldwideResults() {
  const currentQuery = normalizeQuery(elements.search.value);
  const isCurrentSearch = currentQuery && currentQuery === normalizeQuery(worldwideQuery);
  const hasResults = isCurrentSearch && worldwideResults.length > 0;
  elements.geoResultsSection.hidden = !hasResults;
  elements.geoResultsGrid.innerHTML = elements.geoResultsSection.hidden
    ? ""
    : worldwideResults.map(worldwideResultMarkup).join("");
  elements.geoResultsCount.textContent = worldwideResults.length
    ? `${worldwideResults.length} ${worldwideResults.length === 1 ? "resultado" : "resultados"}`
    : "";
  const hasLocalResults = elements.grid.querySelector(".place-card") !== null;
  elements.empty.hidden = hasLocalResults || hasResults;
}

function setSearchStatus(message, state = "info", query = elements.search.value) {
  if (normalizeQuery(query) !== normalizeQuery(elements.search.value)) return;
  elements.searchStatus.replaceChildren();
  elements.searchStatus.className = `search-status${state === "loading" ? " is-loading" : ""}${state === "error" ? " is-error" : ""}`;
  elements.searchStatus.setAttribute("role", state === "error" ? "alert" : "status");
  if (state === "loading") {
    const spinner = document.createElement("span");
    spinner.className = "loader";
    spinner.setAttribute("aria-hidden", "true");
    elements.searchStatus.append(spinner);
  } else if (state === "error") {
    const icon = document.createElement("i");
    icon.className = "fa-solid fa-circle-exclamation";
    icon.setAttribute("aria-hidden", "true");
    elements.searchStatus.append(icon);
  }
  elements.searchStatus.append(document.createTextNode(message));
  elements.searchStatus.hidden = !message;
}

async function searchWorldwide(query) {
  const normalized = normalizeQuery(query);
  const requestId = ++worldwideRequestId;
  worldwideQuery = query.trim();
  worldwideResults = [];
  renderWorldwideResults();

  if (!normalized) {
    setSearchStatus("Digite uma cidade, país, região ou ponto turístico para pesquisar.", "error", query);
    return;
  }
  if (query.trim().length > 120) {
    setSearchStatus("A busca deve ter até 120 caracteres.", "error", query);
    return;
  }

  const cachedResults = worldwideCache.get(normalized);
  if (cachedResults) {
    worldwideResults = cachedResults;
    renderWorldwideResults();
    setSearchStatus(
      cachedResults.length ? "Resultados da busca mundial." : "Nenhum destino foi encontrado. Tente outro nome ou região.",
      "info",
      query
    );
    return;
  }

  setSearchStatus("Buscando cidades, regiões e pontos turísticos no mapa...", "loading", query);
  try {
    const results = await searchNominatim(query.trim(), { limit: "8" });
    if (requestId !== worldwideRequestId) return;
    worldwideCache.set(normalized, results);
    worldwideResults = results;
    renderWorldwideResults();
    setSearchStatus(
      results.length
        ? "Resultados da busca mundial."
        : "Nenhum destino foi encontrado. Tente outro nome ou região.",
      "info",
      query
    );
  } catch (error) {
    if (requestId !== worldwideRequestId) return;
    console.error("A busca mundial de locais falhou.", error);
    const timedOut = error.name === "AbortError";
    setSearchStatus(
      timedOut
        ? "A busca demorou demais. Verifique sua conexão e tente novamente."
        : "Não foi possível consultar a busca mundial. Verifique sua conexão e tente novamente.",
      "error",
      query
    );
  }
}

const LIVE_CATEGORIES = new Set(["Restaurantes", "Bares", "Baladas e casas noturnas", "Hospedagens"]);

function registerPlaces(newPlaces) {
  const byId = new Map(places.map((place) => [place.id, place]));
  for (const place of newPlaces) byId.set(place.id, place);
  places = [...byId.values()];
  populateDistricts();
}

async function loadCategoryResults(category, query = "") {
  elements.category.value = category;
  elements.search.value = query;
  worldwideRequestId++;
  worldwideResults = [];
  worldwideQuery = "";
  renderWorldwideResults();
  renderPlaces();
  if (category === "Eventos") {
    setSearchStatus("Agenda futura não disponível: este guia não está conectado a uma fonte oficial de eventos e não publica eventos sem confirmação.", "info", query);
    return;
  }
  if (!LIVE_CATEGORIES.has(category)) {
    setSearchStatus("", "info", query);
    return;
  }

  const requestId = ++liveCategoryRequestId;
  setSearchStatus(`Consultando estabelecimentos cadastrados no OpenStreetMap: ${category.toLocaleLowerCase("pt-BR")}...`, "loading", query);
  try {
    const results = await fetchLiveCategory(category, { query });
    if (requestId !== liveCategoryRequestId) return;
    registerPlaces(results);
    renderPlaces();
    const matched = filteredPlaces().length;
    const cappedNotice = results.length >= 100
      ? " A consulta atingiu o limite de 100 registros; a listagem pode não ser completa."
      : "";
    setSearchStatus(
      results.length
        ? `${matched} ${matched === 1 ? "lugar exibido" : "lugares exibidos"} em ${category.toLocaleLowerCase("pt-BR")}. Fonte: OpenStreetMap; informações dependem dos cadastros existentes.${cappedNotice}`
        : `Nenhum local desta categoria foi encontrado na fonte pública. Tente novamente mais tarde.`,
      "info",
      query
    );
  } catch (error) {
    if (requestId !== liveCategoryRequestId) return;
    console.error(`Não foi possível carregar a categoria ${category}.`, error);
    setSearchStatus("A busca de estabelecimentos está indisponível no momento. As atrações locais continuam acessíveis; tente novamente mais tarde.", "error", query);
  }
}

function showNearbyResults(results, center) {
  const nearbyStatic = staticPlaces.map((place) => ({
    ...place,
    proximidade: haversineDistance(center.latitude, center.longitude, place.latitude, place.longitude)
  })).filter((place) => place.proximidade <= 5000);
  const combined = [];
  for (const place of [...nearbyStatic, ...results]) {
    const duplicate = combined.some((existing) =>
      normalizeQuery(existing.nome) === normalizeQuery(place.nome) &&
      haversineDistance(existing.latitude, existing.longitude, place.latitude, place.longitude) < 80
    );
    if (!duplicate) combined.push(place);
  }
  combined.sort((a, b) => a.proximidade - b.proximidade);
  registerPlaces(combined);
  elements.nearbyResultsSection.hidden = false;
  elements.nearbyResultsGrid.innerHTML = combined.map(cardMarkup).join("");
  elements.nearbyResultsCount.textContent = `${combined.length} ${combined.length === 1 ? "local" : "locais"} em até 5 km`;
  elements.nearbyResultsGrid.hidden = combined.length === 0;
  renderNearbyMap(combined, center);
  return combined.length;
}

async function searchNearby(center, locationName) {
  const requestId = ++nearbyRequestId;
  elements.nearbySearch.disabled = true;
  elements.nearbyManual.disabled = true;
  elements.nearbyResultsSection.hidden = false;
  elements.nearbyResultsGrid.innerHTML = "";
  elements.nearbyResultsCount.textContent = "Buscando...";
  setSearchStatus(`Buscando lugares próximos de ${locationName}...`, "loading");
  try {
    const results = await fetchNearbyPlaces(center, 5000);
    if (requestId !== nearbyRequestId) return;
    const count = showNearbyResults(results, center);
    setSearchStatus(
      count
        ? `${count} locais encontrados até 5 km de ${locationName}. Distâncias em linha reta.`
        : `Nenhum local foi encontrado até 5 km de ${locationName}.`,
      "info"
    );
  } catch (error) {
    if (requestId !== nearbyRequestId) return;
    console.error("A busca por locais próximos falhou.", error);
    const count = showNearbyResults([], center);
    elements.nearbyResultsCount.textContent = `${count} ${count === 1 ? "local" : "locais"} locais`;
    setSearchStatus(
      count
        ? "A fonte de lugares próximos está indisponível; mostrando apenas atrações cadastradas neste guia."
        : "Não foi possível consultar os lugares próximos. Confira sua conexão ou tente pesquisar outro endereço.",
      "error"
    );
  } finally {
    if (requestId === nearbyRequestId) {
      elements.nearbySearch.disabled = false;
      elements.nearbyManual.disabled = false;
    }
  }
}

function renderFavorites() {
  const saved = favorites.list().map((id) => places.find((place) => place.id === id) || favorites.get(id)).filter(Boolean);
  elements.favoritesGrid.innerHTML = saved.map(cardMarkup).join("");
  elements.favoritesGrid.hidden = saved.length === 0;
  elements.favoritesEmpty.hidden = saved.length !== 0;
  elements.favoriteCount.textContent = String(saved.length);
  elements.favoritesCount.textContent = `${saved.length} ${saved.length === 1 ? "lugar salvo" : "lugares salvos"}`;
}

function renderItinerary() {
  const stops = itinerary.list().map((id) => places.find((place) => place.id === id) || itinerary.get(id)).filter(Boolean);
  elements.itineraryList.innerHTML = stops.map((place, index) => `
    <article class="itinerary-stop">
      <span class="stop-number" aria-label="Parada ${index + 1}">${index + 1}</span>
      <div class="stop-info"><h3>${escapeHtml(place.nome)}</h3><p>${escapeHtml(place.categoria)} · ${escapeHtml(locationLabel(place))}</p></div>
      <div class="stop-actions" aria-label="Ações da parada">
        <button class="stop-action" type="button" data-move="${escapeHtml(place.id)}" data-offset="-1" aria-label="Mover ${escapeHtml(place.nome)} para cima" ${index === 0 ? "disabled" : ""}><i class="fa-solid fa-arrow-up" aria-hidden="true"></i></button>
        <button class="stop-action" type="button" data-move="${escapeHtml(place.id)}" data-offset="1" aria-label="Mover ${escapeHtml(place.nome)} para baixo" ${index === stops.length - 1 ? "disabled" : ""}><i class="fa-solid fa-arrow-down" aria-hidden="true"></i></button>
        <button class="stop-action" type="button" data-remove-stop="${escapeHtml(place.id)}" aria-label="Remover ${escapeHtml(place.nome)} do roteiro"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
    </article>`).join("");
  elements.itineraryList.hidden = stops.length === 0;
  elements.itineraryEmpty.hidden = stops.length !== 0;
  elements.itineraryCount.textContent = `${stops.length} ${stops.length === 1 ? "parada" : "paradas"}`;
  elements.mapStopCount.textContent = stops.length ? `${stops.length} ${stops.length === 1 ? "local no mapa" : "locais no mapa"}` : "Adicione lugares ao roteiro";
  itineraryRouteGeometry = null;
  renderItineraryMap(stops);
  const requestId = ++itineraryRouteRequestId;
  window.clearTimeout(routeTimer);
  if (stops.length < 2) {
    elements.routeStatus.textContent = "";
    elements.routeStatus.className = "route-status";
    return;
  }
  elements.routeStatus.textContent = "Calculando trajeto de carro com o serviço de rotas...";
  elements.routeStatus.className = "route-status is-loading";
  routeTimer = window.setTimeout(async () => {
    try {
      const route = await fetchDrivingRoute(stops);
      if (requestId !== itineraryRouteRequestId) return;
      itineraryRouteGeometry = route.geometry;
      elements.routeStatus.textContent = `Estimativa de carro: ${route.distanceKm.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km · ${route.durationMinutes} min. Rota calculada via OpenStreetMap (OSRM); trânsito e pausas não incluídos.`;
      elements.routeStatus.className = "route-status";
      renderItineraryMap(stops, itineraryRouteGeometry);
    } catch (error) {
      if (requestId !== itineraryRouteRequestId) return;
      console.error("Não foi possível calcular a rota do roteiro.", error);
      elements.routeStatus.textContent = "Não foi possível calcular a rota agora. O mapa e a ordem das paradas continuam disponíveis.";
      elements.routeStatus.className = "route-status is-error";
    }
  }, 650);
}

function populateCategories() {
  const categories = [
    "Pontos turísticos", "Restaurantes", "Bares",
    "Baladas e casas noturnas", "Hospedagens", "Eventos",
    ...new Set(places.map((place) => place.categoria))
  ];
  for (const category of new Set(categories)) {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    elements.category.append(option);
  }
}

function populateDistricts() {
  const selected = elements.district.value;
  const districts = [...new Set(places.map((place) => place.distrito).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  elements.district.replaceChildren(new Option("Todos os bairros", ""));
  for (const district of districts) elements.district.add(new Option(district, district));
  if (districts.includes(selected)) elements.district.value = selected;
}

function openDetails(id) {
  const place = places.find((item) => item.id === id);
  if (!place) return;
  try {
    sessionStorage.setItem("vivalocal-selected-place", JSON.stringify(place));
  } catch (error) {
    console.warn("Não foi possível guardar temporariamente os detalhes deste lugar.", error);
  }
  const favorite = favorites.has(id);
  const added = itinerary.has(id);
  const phone = place.telefone || "Informação não disponível";
  const website = safeExternalUrl(place.site || "");
  const source = safeExternalUrl(place.fonteDescricao || "");
  const hasImages = Array.isArray(place.imagens) && place.imagens.length > 0;
  const fullDetails = place.id.startsWith("osm-")
    ? `<a class="button button-outline" href="./pages/estabelecimento.html?id=${encodeURIComponent(place.id)}" data-open-place="${escapeHtml(place.id)}"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i> Página do local</a>`
    : "";
  elements.detailContent.innerHTML = `
    <div class="detail-gallery">
      ${hasImages ? place.imagens.slice(0, 2).map((image, index) => safeExternalUrl(image) ? `<img src="${escapeHtml(safeExternalUrl(image))}" alt="${escapeHtml(place.nome)}${index ? " — outra vista" : ""}" loading="eager">` : "").filter(Boolean).join("") || `<div class="place-image-placeholder"><i class="fa-solid fa-location-dot" aria-hidden="true"></i><span>Fotografia não disponível</span></div>` : `<div class="place-image-placeholder"><i class="fa-solid fa-location-dot" aria-hidden="true"></i><span>Fotografia não disponível</span></div>`}
      <span class="gallery-count"><i class="fa-regular fa-images" aria-hidden="true"></i> ${hasImages ? `${place.imagens.length} foto${place.imagens.length === 1 ? "" : "s"} com fonte disponível` : "Fotografia não disponível"}</span>
    </div>
    <div class="detail-body">
      <span class="detail-category">${escapeHtml(place.categoria)}</span>
      <h2 id="detail-title">${escapeHtml(place.nome)}</h2>
      <div class="detail-rating-line">${place.avaliacao !== null && place.avaliacao !== "" ? `<span><i class="fa-solid fa-star" aria-hidden="true"></i> ${Number(place.avaliacao).toFixed(1)}</span>` : "<span>Avaliação não disponível</span>"}<span>·</span><span>${escapeHtml(priceLabel(place.preco))}</span></div>
      <p class="detail-description">${escapeHtml(place.descricao)}</p>
      <div class="detail-facts">
        <div class="detail-fact"><i class="fa-solid fa-location-dot" aria-hidden="true"></i><span><strong>Endereço</strong>${escapeHtml(place.endereco)}, ${escapeHtml(locationLabel(place))}</span></div>
        <div class="detail-fact"><i class="fa-regular fa-clock" aria-hidden="true"></i><span><strong>Horário</strong>${escapeHtml(place.horarioFuncionamento || "Informação não disponível")}</span></div>
        <div class="detail-fact"><i class="fa-solid fa-phone" aria-hidden="true"></i><span><strong>Contato</strong>${escapeHtml(phone)}</span></div>
        <div class="detail-fact"><i class="fa-solid fa-tag" aria-hidden="true"></i><span><strong>Faixa de preço</strong>${escapeHtml(priceLabel(place.preco))}</span></div>
        ${website ? `<div class="detail-fact"><i class="fa-solid fa-globe" aria-hidden="true"></i><span><strong>Site</strong><a href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer">Abrir site cadastrado</a></span></div>` : ""}
      </div>
      <div id="detail-map" class="detail-mini-map" role="application" aria-label="Mapa de localização de ${escapeHtml(place.nome)}"></div>
      <div class="detail-actions">
        <button class="button button-outline" type="button" data-favorite="${escapeHtml(id)}" aria-pressed="${favorite}"><i class="${favorite ? "fa-solid" : "fa-regular"} fa-heart" aria-hidden="true"></i> ${favorite ? "Salvo nos favoritos" : "Adicionar aos favoritos"}</button>
        <button class="button button-primary" type="button" data-add-itinerary="${escapeHtml(id)}"><i class="fa-solid ${added ? "fa-check" : "fa-route"}" aria-hidden="true"></i> ${added ? "No seu roteiro" : "Adicionar ao roteiro"}</button>
        ${fullDetails}
      </div>
      ${source ? `<p class="tourism-attribution">Fonte dos dados: <a href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(place.fonteDados || "consultar cadastro original")}</a>.</p>` : ""}
      <p class="detail-demo">Confirme horários e condições de visita nos canais oficiais antes de ir.</p>
    </div>`;
  if (!elements.dialog.open) elements.dialog.showModal();
  renderDetailMap(place);
}

function toggleFavorite(id) {
  const place = places.find((item) => item.id === id);
  if (!place) return;
  const result = favorites.toggle(id, place);
  persistMessage(result.persisted);
  renderPlaces();
  renderFavorites();
  if (elements.dialog.open) openDetails(id);
  showToast(result.saved ? "Lugar adicionado aos favoritos." : "Lugar removido dos favoritos.");
}

function resetFilters() {
  elements.search.value = "";
  document.querySelectorAll(".search-form input").forEach((input) => { input.value = ""; });
  elements.nearbyLocation.value = "";
  document.querySelectorAll(".search-suggestions").forEach((list) => { list.hidden = true; });
  elements.category.value = "";
  elements.district.value = "";
  elements.music.value = "";
  elements.price.value = "";
  elements.rating.value = "";
  elements.sort.value = "featured";
  worldwideRequestId++;
  worldwideResults = [];
  worldwideQuery = "";
  elements.searchStatus.hidden = true;
  elements.geoResultsSection.hidden = true;
  elements.nearbyResultsSection.hidden = true;
  nearbyRequestId++;
  liveCategoryRequestId++;
  renderPlaces();
}

document.addEventListener("click", (event) => {
  const openPlaceLink = event.target.closest("[data-open-place]");
  if (openPlaceLink) {
    const place = places.find((item) => item.id === openPlaceLink.dataset.openPlace);
    if (place) {
      try {
        sessionStorage.setItem("vivalocal-selected-place", JSON.stringify(place));
      } catch (error) {
        console.warn("Não foi possível guardar temporariamente os detalhes deste lugar.", error);
      }
    }
    return;
  }
  const suggestion = event.target.closest("[data-search-suggestion]");
  if (suggestion) {
    const form = suggestion.closest(".search-form");
    const input = form.querySelector("input");
    const query = suggestion.dataset.searchSuggestion || input.value;
    form.querySelector(".search-suggestions").hidden = true;
    input.value = query;
    executeSearch(query, form.classList.contains("hero-search"));
    return;
  }
  const favoriteButton = event.target.closest("[data-favorite]");
  if (favoriteButton) {
    toggleFavorite(favoriteButton.dataset.favorite);
    return;
  }
  const detailButton = event.target.closest("[data-detail]");
  if (detailButton) {
    openDetails(detailButton.dataset.detail);
    return;
  }
  const addButton = event.target.closest("[data-add-itinerary]");
  if (addButton) {
    const place = places.find((item) => item.id === addButton.dataset.addItinerary);
    const result = itinerary.add(addButton.dataset.addItinerary, place);
    if (!result.added) {
      showToast("Este lugar já está no seu roteiro.");
      return;
    }
    persistMessage(result.persisted);
    renderItinerary();
    openDetails(addButton.dataset.addItinerary);
    showToast(`${place.nome} adicionado ao roteiro.`);
    return;
  }
  const removeButton = event.target.closest("[data-remove-stop]");
  if (removeButton) {
    persistMessage(itinerary.remove(removeButton.dataset.removeStop));
    renderItinerary();
    showToast("Parada removida do roteiro.");
    return;
  }
  const moveButton = event.target.closest("[data-move]");
  if (moveButton && !moveButton.disabled) {
    persistMessage(itinerary.move(moveButton.dataset.move, Number(moveButton.dataset.offset)));
    renderItinerary();
    return;
  }
  const categoryLink = event.target.closest("[data-category]");
  if (categoryLink) {
    const category = categoryLink.dataset.category;
    void loadCategoryResults(category);
    document.querySelectorAll(".primary-nav a").forEach((link) => link.classList.toggle("active", link.dataset.category === categoryLink.dataset.category));
    document.querySelector(".primary-nav").classList.remove("is-open");
  }
  if (event.target.closest(".primary-nav a")) closeMobileMenu();
});

for (const filter of [elements.search, elements.category, elements.district, elements.music, elements.price, elements.rating, elements.sort]) {
  filter.addEventListener(filter === elements.search ? "input" : "change", () => {
    if (filter === elements.category) {
      const category = elements.category.value;
      if (LIVE_CATEGORIES.has(category) || category === "Eventos") {
        void loadCategoryResults(category);
        return;
      }
      liveCategoryRequestId++;
      elements.searchStatus.hidden = true;
    }
    renderPlaces();
    if (filter !== elements.search && LIVE_CATEGORIES.has(elements.category.value)) {
      const count = filteredPlaces().length;
      setSearchStatus(`${count} ${count === 1 ? "lugar encontrado" : "lugares encontrados"} com os filtros selecionados.`, "info");
    }
    if (filter === elements.search) {
      renderWorldwideResults();
      if (normalizeQuery(elements.search.value) !== normalizeQuery(worldwideQuery)) {
        elements.searchStatus.hidden = true;
      }
    }
  });
}

document.getElementById("clear-filters").addEventListener("click", resetFilters);
document.getElementById("empty-clear").addEventListener("click", resetFilters);
elements.nearbySearch.addEventListener("click", () => {
  if (!navigator.geolocation) {
    setSearchStatus("Este navegador não oferece localização. Pesquise manualmente por um bairro ou endereço.", "error");
    elements.nearbyLocation.focus();
    return;
  }
  elements.nearbyResultsSection.hidden = false;
  elements.nearbyResultsCount.textContent = "Obtendo sua localização...";
  setSearchStatus("Aguardando permissão para usar sua localização...", "loading");
  elements.nearbySearch.disabled = true;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => void searchNearby(
      { latitude: coords.latitude, longitude: coords.longitude },
      "sua localização"
    ),
    (error) => {
      const message = error.code === error.PERMISSION_DENIED
        ? "A localização foi negada. Você ainda pode pesquisar manualmente por bairro ou endereço."
        : error.code === error.TIMEOUT
          ? "Não foi possível obter sua localização a tempo. Tente novamente ou pesquise um endereço."
          : "Não foi possível obter sua localização. Pesquise manualmente por bairro ou endereço.";
      setSearchStatus(message, "error");
      elements.nearbyResultsCount.textContent = "";
      elements.nearbySearch.disabled = false;
    },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
  );
});
elements.nearbyManual.addEventListener("click", async () => {
  const query = elements.nearbyLocation.value.trim();
  if (!query) {
    setSearchStatus("Digite um bairro ou endereço para pesquisar locais próximos.", "error");
    elements.nearbyLocation.focus();
    return;
  }
  elements.nearbyManual.disabled = true;
  setSearchStatus("Localizando o endereço...", "loading");
  try {
    const center = await geocodeAddress(query);
    if (!center) {
      setSearchStatus("Não encontramos esse endereço. Tente informar um bairro ou endereço mais específico.", "error");
      return;
    }
    await searchNearby(center, center.label);
  } catch (error) {
    console.error("Não foi possível localizar o endereço informado.", error);
    setSearchStatus("Não foi possível consultar esse endereço. Verifique a conexão e tente novamente.", "error");
  } finally {
    elements.nearbyManual.disabled = false;
  }
});
elements.nearbyLocation.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    elements.nearbyManual.click();
  }
});
function hideSuggestions(form) {
  const list = form.querySelector(".search-suggestions");
  if (list) list.hidden = true;
  form.querySelector("input").setAttribute("aria-expanded", "false");
}

function renderSuggestions(form) {
  const input = form.querySelector("input");
  const list = form.querySelector(".search-suggestions");
  const query = input.value.trim();
  const matches = getPlaceSuggestions(places, query);
  if (!query || !matches.length) {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    return;
  }

  list.innerHTML = `${matches.map((place) => `
    <button class="search-suggestion" type="button" role="option" data-search-suggestion="${escapeHtml(place.nome)}">
      <span class="suggestion-pin"><i class="fa-solid fa-location-dot" aria-hidden="true"></i></span>
      <span class="suggestion-copy"><strong>${escapeHtml(place.nome)}</strong><small>${escapeHtml(place.categoria)} · ${escapeHtml(place.cidade)}, ${escapeHtml(place.estado)}</small></span>
      <i class="fa-solid fa-arrow-up-right-from-square suggestion-arrow" aria-hidden="true"></i>
    </button>`).join("")}
    <button class="search-suggestion suggestion-search-all" type="button" role="option" data-search-suggestion="${escapeHtml(query)}"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Pesquisar “${escapeHtml(query)}”</button>`;
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

function executeSearch(query, scrollToResults = false) {
  if (!query.trim()) {
    elements.search.value = "";
    renderPlaces();
    searchWorldwide("");
    if (scrollToResults) document.getElementById("explorar").scrollIntoView({ behavior: "smooth" });
    return;
  }
  elements.search.value = query;
  if (query.length > 120) {
    setSearchStatus("A busca deve ter até 120 caracteres.", "error", query);
    return;
  }
  const liveCategory = inferLiveCategory(query);
  if (liveCategory) {
    void loadCategoryResults(liveCategory, query);
    if (scrollToResults) {
      document.getElementById("explorar").scrollIntoView({ behavior: "smooth" });
      elements.search.focus({ preventScroll: true });
    }
    return;
  }
  renderPlaces();
  const localMatches = filteredPlaces();
  if (localMatches.length) {
    worldwideRequestId++;
    worldwideQuery = query.trim();
    worldwideResults = [];
    renderWorldwideResults();
    setSearchStatus(
      `${localMatches.length} ${localMatches.length === 1 ? "atração encontrada" : "atrações encontradas"} no guia de Curitiba.`,
      "info",
      query
    );
  } else {
    searchWorldwide(query);
  }
  if (scrollToResults) {
    document.getElementById("explorar").scrollIntoView({ behavior: "smooth" });
    elements.search.focus({ preventScroll: true });
  }
}

document.querySelectorAll(".search-form").forEach((form) => {
  const input = form.querySelector("input");
  form.querySelector(".search-suggestions").addEventListener("mousedown", (event) => {
    if (event.target.closest("[data-search-suggestion]")) event.preventDefault();
  });
  input.addEventListener("input", () => renderSuggestions(form));
  input.addEventListener("focus", () => renderSuggestions(form));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideSuggestions(form);
    if (event.key === "ArrowDown" && !form.querySelector(".search-suggestions").hidden) {
      event.preventDefault();
      form.querySelector(".search-suggestion").focus();
    }
  });
  input.addEventListener("blur", () => window.setTimeout(() => {
    if (!form.contains(document.activeElement)) hideSuggestions(form);
  }, 300));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = input.value.trim();
    hideSuggestions(form);
    executeSearch(query, form.classList.contains("hero-search"));
  });
});
document.querySelector(".mobile-menu-toggle").addEventListener("click", (event) => {
  const nav = document.querySelector(".primary-nav");
  const open = nav.classList.toggle("is-open");
  event.currentTarget.setAttribute("aria-expanded", String(open));
  event.currentTarget.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
  event.currentTarget.innerHTML = `<i class="fa-solid ${open ? "fa-xmark" : "fa-bars"}" aria-hidden="true"></i>`;
});
function closeMobileMenu() {
  const nav = document.querySelector(".primary-nav");
  nav.classList.remove("is-open");
  const toggle = document.querySelector(".mobile-menu-toggle");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Abrir menu");
  toggle.innerHTML = '<i class="fa-solid fa-bars" aria-hidden="true"></i>';
}
document.querySelector(".dialog-close").addEventListener("click", () => elements.dialog.close());
elements.dialog.addEventListener("click", (event) => {
  if (event.target === elements.dialog) elements.dialog.close();
});
window.addEventListener("hashchange", () => {
  const target = location.hash.slice(1);
  document.querySelectorAll(".primary-nav a").forEach((link) => {
    link.classList.toggle("active", link.dataset.nav === target || (target === "explorar" && link.dataset.category === elements.category.value));
  });
});

async function initialize() {
  try {
    const response = await fetch("./data/estabelecimentos.json");
    if (!response.ok) throw new Error(`Falha ao carregar os dados: HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new TypeError("O arquivo de estabelecimentos deve conter uma lista.");
    places = data.filter((place) =>
      place && typeof place.id === "string" && typeof place.nome === "string" &&
      Array.isArray(place.imagens) && Number.isFinite(Number(place.latitude)) &&
      Number.isFinite(Number(place.longitude)) &&
      (place.avaliacao === null || place.avaliacao === "" || Number.isFinite(Number(place.avaliacao))) &&
      (place.preco === null || place.preco === "" || Number.isFinite(Number(place.preco)))
    );
    staticPlaces = places.filter((place) => place.tipo === "ponto-turistico");
    if (places.length !== data.length) console.warn("Alguns estabelecimentos com dados incompletos foram ignorados.");
    populateCategories();
    elements.loading.hidden = true;
    renderPlaces();
    renderFavorites();
    renderItinerary();
    if (!window.L) showToast("Mapas indisponíveis: verifique a conexão para carregar o Leaflet.");
  } catch (error) {
    console.error("Não foi possível carregar o catálogo de lugares.", error);
    elements.loading.innerHTML = `<span class="empty-icon"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i></span><span>Não foi possível carregar os lugares. Execute o site em um servidor local e confira o arquivo <code>data/estabelecimentos.json</code>.</span>`;
    elements.loading.setAttribute("role", "alert");
  }
}

initialize();
