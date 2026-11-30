import { createFavorites } from "./favorites.js";
import { createItinerary } from "./itinerary.js";
import { priceLabel } from "./search.js";

const elements = {
  loading: document.getElementById("attraction-loading"),
  error: document.getElementById("attraction-error"),
  content: document.getElementById("attraction-content"),
  name: document.getElementById("attraction-name"),
  category: document.getElementById("attraction-category"),
  location: document.getElementById("attraction-location"),
  rating: document.getElementById("attraction-rating"),
  image: document.getElementById("attraction-image"),
  imageCredit: document.getElementById("attraction-image-credit"),
  description: document.getElementById("attraction-description"),
  wikipediaAttribution: document.getElementById("wikipedia-attribution"),
  address: document.getElementById("attraction-address"),
  city: document.getElementById("attraction-city"),
  hours: document.getElementById("attraction-hours"),
  visitorInfo: document.getElementById("attraction-visitor-info"),
  coordinates: document.getElementById("attraction-coordinates"),
  reviews: document.getElementById("attraction-reviews"),
  source: document.getElementById("attraction-source"),
  favorite: document.getElementById("attraction-favorite"),
  itinerary: document.getElementById("attraction-itinerary"),
  map: document.getElementById("attraction-map"),
  mapLink: document.getElementById("open-street-map"),
  toast: document.getElementById("toast")
};

const favorites = createFavorites();
const itinerary = createItinerary();
let currentPlace;
let map;
let toastTimer;

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2800);
}

function renderFavoriteButton() {
  const saved = favorites.has(currentPlace.id);
  elements.favorite.innerHTML = `<i class="${saved ? "fa-solid" : "fa-regular"} fa-heart" aria-hidden="true"></i> ${saved ? "Salvo nos favoritos" : "Adicionar aos favoritos"}`;
  elements.favorite.setAttribute("aria-pressed", String(saved));
}

function renderItineraryButton() {
  const added = itinerary.has(currentPlace.id);
  elements.itinerary.innerHTML = `<i class="fa-solid ${added ? "fa-check" : "fa-route"}" aria-hidden="true"></i> ${added ? "Adicionado ao roteiro" : "Adicionar ao roteiro"}`;
}

function renderMap(place) {
  if (!window.L) {
    elements.map.textContent = "Mapa indisponível. Confira as coordenadas no link do OpenStreetMap.";
    return;
  }
  if (map) map.remove();
  map = window.L.map(elements.map, { scrollWheelZoom: false }).setView([place.latitude, place.longitude], 15);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(map);
  window.L.marker([place.latitude, place.longitude]).addTo(map).bindPopup(`<strong>${place.nome}</strong><br>${place.endereco}`);
  window.setTimeout(() => map.invalidateSize(), 100);
}

function render(place, article) {
  currentPlace = place;
  document.title = `${place.nome} — VivaLocal`;
  elements.name.textContent = place.nome;
  elements.category.textContent = place.categoria;
  elements.location.textContent = `${place.cidade}, ${place.estado}`;
  elements.image.src = place.imagens[0] || "";
  elements.image.alt = `Fotografia de ${place.nome}, Curitiba`;
  elements.imageCredit.replaceChildren();
  if (place.fonteImagens) {
    const link = document.createElement("a");
    link.href = place.fonteImagens;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Ver autoria e licença da fotografia";
    elements.imageCredit.append(link);
  } else {
    elements.imageCredit.textContent = "Fotografia indisponível.";
  }

  elements.description.textContent = place.descricao || "Descrição não disponível.";
  elements.address.textContent = place.endereco || "Endereço não informado.";
  elements.city.textContent = `${place.cidade}, ${place.estado}`;
  elements.hours.textContent = place.horarioFuncionamento || "Horário não confirmado; consulte os canais oficiais antes da visita.";
  elements.visitorInfo.textContent = place.preco === null || place.preco === ""
    ? "Valores e condições de visita não confirmados; consulte o local."
    : priceLabel(place.preco);
  elements.coordinates.textContent = `${Number(place.latitude).toFixed(5)}, ${Number(place.longitude).toFixed(5)}`;
  elements.reviews.textContent = place.avaliacao === null || place.avaliacao === ""
    ? "Não há avaliação verificada disponível neste guia."
    : `${Number(place.avaliacao).toFixed(1)} — avaliação ilustrativa do catálogo.`;
  elements.rating.textContent = place.avaliacao === null || place.avaliacao === ""
    ? "Sem avaliações verificadas"
    : `${Number(place.avaliacao).toFixed(1)} · ${Number(place.preco) ? priceLabel(place.preco) : "Consulte o local"}`;
  elements.source.replaceChildren();
  if (place.fonteDescricao) {
    const sourceLink = document.createElement("a");
    sourceLink.href = place.fonteDescricao;
    sourceLink.target = "_blank";
    sourceLink.rel = "noopener noreferrer";
    sourceLink.textContent = article ? "Ler a fonte e o histórico completos" : "Consultar informações de referência";
    elements.source.append(sourceLink, document.createTextNode(" · Consulte a fonte para informações atualizadas."));
  } else {
    elements.source.textContent = "As informações sobre o local devem ser confirmadas com a administração responsável.";
  }
  if (article) {
    const link = document.createElement("a");
    link.href = article;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Wikipedia contributors";
    elements.wikipediaAttribution.append("Texto de referência: ", link, " (CC BY-SA).");
    elements.wikipediaAttribution.hidden = false;
  }
  elements.mapLink.href = `https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`;
  renderFavoriteButton();
  renderItineraryButton();
  elements.loading.hidden = true;
  elements.content.hidden = false;
  renderMap(place);
}

async function loadAttraction() {
  const id = new URLSearchParams(location.search).get("id");
  if (!id || id.length > 100) {
    elements.loading.hidden = true;
    elements.error.hidden = false;
    return;
  }
  try {
    const response = await fetch("../data/estabelecimentos.json");
    if (!response.ok) throw new Error(`Catálogo indisponível (HTTP ${response.status}).`);
    const places = await response.json();
    currentPlace = places.find((place) => place.id === id);
    if (!currentPlace || currentPlace.tipo !== "ponto-turistico") {
      elements.loading.hidden = true;
      elements.error.hidden = false;
      return;
    }

    let article;
    if (currentPlace.wikipediaTitle) {
      try {
        const title = encodeURIComponent(currentPlace.wikipediaTitle.replace(/ /g, "_"));
        const wikiResponse = await fetch(`https://pt.wikipedia.org/api/rest_v1/page/summary/${title}`);
        if (wikiResponse.ok) {
          const summary = await wikiResponse.json();
          if (summary.type === "standard") {
            if (summary.thumbnail?.source && currentPlace.id !== "parque-barigui") {
              currentPlace.imagens = [summary.thumbnail.source];
            }
            if (summary.extract && summary.extract.length > currentPlace.descricao.length) {
              currentPlace.descricao = summary.extract;
            }
            if (summary.coordinates && Number.isFinite(summary.coordinates.lat) && Number.isFinite(summary.coordinates.lon)) {
              currentPlace.latitude = summary.coordinates.lat;
              currentPlace.longitude = summary.coordinates.lon;
            }
            article = summary.content_urls?.desktop?.page;
          }
        }
      } catch (error) {
        console.warn("A referência da Wikipedia não respondeu; serão exibidos os dados locais.", error);
      }
    }
    render(currentPlace, article);
  } catch (error) {
    console.error("Não foi possível carregar os dados da atração.", error);
    elements.loading.hidden = true;
    elements.error.hidden = false;
    elements.error.querySelector("p").textContent = "Não foi possível carregar o catálogo. Verifique a conexão e tente novamente.";
  }
}

elements.favorite.addEventListener("click", () => {
  const result = favorites.toggle(currentPlace.id);
  renderFavoriteButton();
  showToast(result.saved ? "Atração adicionada aos favoritos." : "Atração removida dos favoritos.");
  if (!result.persisted) showToast("Não foi possível salvar os favoritos neste navegador.");
});

elements.itinerary.addEventListener("click", () => {
  if (itinerary.has(currentPlace.id)) {
    showToast("Esta atração já está no seu roteiro.");
    return;
  }
  const result = itinerary.add(currentPlace.id);
  renderItineraryButton();
  showToast(result.persisted ? "Atração adicionada ao roteiro." : "Não foi possível salvar o roteiro neste navegador.");
});

loadAttraction();
