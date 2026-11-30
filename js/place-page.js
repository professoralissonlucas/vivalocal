import { createFavorites } from "./favorites.js";
import { createItinerary } from "./itinerary.js";

const byId = (id) => document.getElementById(id);
const elements = {
  loading: byId("place-loading"),
  error: byId("place-error"),
  content: byId("place-content"),
  category: byId("place-category"),
  name: byId("place-name"),
  city: byId("place-city"),
  rating: byId("place-rating"),
  image: byId("place-image"),
  imageEmpty: byId("place-image-empty"),
  imageSource: byId("place-image-source"),
  description: byId("place-description"),
  address: byId("place-address"),
  location: byId("place-location"),
  hours: byId("place-hours"),
  phone: byId("place-phone"),
  priceRating: byId("place-price-rating"),
  checked: byId("place-checked"),
  favorite: byId("place-favorite"),
  itinerary: byId("place-itinerary"),
  links: byId("place-links"),
  source: byId("place-source"),
  map: byId("place-map"),
  mapLink: byId("place-osm-link"),
  toast: byId("toast")
};
const favorites = createFavorites();
const itinerary = createItinerary();
const placeId = new URLSearchParams(location.search).get("id");
let place;
let map;
let toastTimer;

function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function findCachedPlace(id) {
  try {
    const stored = JSON.parse(localStorage.getItem("vivalocal-live-places") || "{}");
    for (const entry of Object.values(stored)) {
      const found = entry?.places?.find((item) => item.id === id);
      if (found) return found;
    }
  } catch (error) {
    console.warn("O cache público de locais não pôde ser lido.", error);
  }
  return null;
}

function readPlace(id) {
  try {
    const selected = JSON.parse(sessionStorage.getItem("vivalocal-selected-place") || "null");
    if (selected?.id === id && typeof selected.nome === "string") return selected;
  } catch (error) {
    console.warn("Os detalhes temporários do local não puderam ser lidos.", error);
  }
  return findCachedPlace(id) || favorites.get(id) || itinerary.get(id);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2800);
}

function renderMap() {
  if (!window.L) {
    elements.map.textContent = "Mapa indisponível. Use o link do OpenStreetMap para consultar a localização.";
    return;
  }
  map = window.L.map(elements.map, { scrollWheelZoom: false }).setView([place.latitude, place.longitude], 15);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(map);
  const marker = window.L.marker([place.latitude, place.longitude]).addTo(map);
  const popup = document.createElement("strong");
  popup.textContent = place.nome;
  marker.bindPopup(popup);
  window.setTimeout(() => map.invalidateSize(), 100);
}

function renderFavorite() {
  const saved = favorites.has(place.id);
  elements.favorite.innerHTML = `<i class="${saved ? "fa-solid" : "fa-regular"} fa-heart" aria-hidden="true"></i> ${saved ? "Salvo nos favoritos" : "Adicionar aos favoritos"}`;
  elements.favorite.setAttribute("aria-pressed", String(saved));
}

function renderItinerary() {
  const added = itinerary.has(place.id);
  elements.itinerary.innerHTML = `<i class="fa-solid ${added ? "fa-check" : "fa-route"}" aria-hidden="true"></i> ${added ? "Adicionado ao roteiro" : "Adicionar ao roteiro"}`;
}

function render() {
  document.title = `${place.nome} — VivaLocal`;
  elements.name.textContent = place.nome;
  elements.category.textContent = place.categoria;
  elements.city.textContent = `${place.cidade || "Cidade não informada"}, ${place.estado || "Estado não informado"}`;
  elements.location.textContent = elements.city.textContent;
  elements.rating.textContent = place.avaliacao === null || place.avaliacao === ""
    ? "Sem avaliação verificada"
    : `${Number(place.avaliacao).toFixed(1)} — fonte: cadastro público`;
  elements.description.textContent = place.descricao || "Descrição não disponível.";
  elements.address.textContent = place.endereco || "Informação não disponível";
  elements.hours.textContent = place.horarioFuncionamento || "Informação não disponível";
  elements.phone.textContent = place.telefone || "Informação não disponível";
  const price = place.preco === null || place.preco === "" ? "Preço não disponível" : `Faixa cadastrada: ${place.preco}`;
  const rating = place.avaliacao === null || place.avaliacao === "" ? "avaliação não disponível" : `avaliação ${Number(place.avaliacao).toFixed(1)}`;
  elements.priceRating.textContent = `${price}; ${rating}.`;
  elements.checked.textContent = place.dataConsulta
    ? new Date(place.dataConsulta).toLocaleString("pt-BR")
    : "Data da consulta não disponível";

  const image = safeUrl(place.imagens?.[0] || "");
  elements.image.hidden = !image;
  elements.imageEmpty.hidden = Boolean(image);
  elements.imageSource.replaceChildren();
  if (image) {
    elements.image.src = image;
    elements.image.alt = `Fotografia de ${place.nome}`;
    const imageSource = safeUrl(place.fonteImagens || "");
    if (imageSource) {
      const link = document.createElement("a");
      link.href = imageSource;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Fonte da imagem";
      elements.imageSource.append(link);
    } else {
      elements.imageSource.textContent = "Fonte da imagem não informada.";
    }
  } else {
    elements.imageSource.textContent = "Fotografia não disponível no cadastro.";
  }

  elements.links.replaceChildren();
  const website = safeUrl(place.site || "");
  if (website) {
    const link = document.createElement("a");
    link.href = website;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "text-link";
    link.textContent = "Site cadastrado";
    elements.links.append(link);
  }
  if (place.telefone) {
    const phone = document.createElement("a");
    phone.href = `tel:${String(place.telefone).replace(/[^\d+]/g, "")}`;
    phone.className = "text-link";
    phone.textContent = "Ligar";
    elements.links.append(phone);
  }
  const maps = document.createElement("a");
  maps.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.latitude},${place.longitude}`)}`;
  maps.target = "_blank";
  maps.rel = "noopener noreferrer";
  maps.className = "text-link";
  maps.textContent = "Abrir no Google Maps";
  elements.links.append(maps);

  elements.source.replaceChildren();
  const source = safeUrl(place.fonteDescricao || "");
  if (source) {
    const link = document.createElement("a");
    link.href = source;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = place.fonteDados || "OpenStreetMap contributors";
    elements.source.append("Fonte dos dados: ", link, ". Os campos não preenchidos não foram confirmados.");
  } else {
    elements.source.textContent = "Fonte dos dados não disponível.";
  }
  elements.mapLink.href = `https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`;
  renderFavorite();
  renderItinerary();
  elements.loading.hidden = true;
  elements.content.hidden = false;
  renderMap();
}

function fail(message) {
  elements.loading.hidden = true;
  elements.error.hidden = false;
  elements.error.querySelector("p").textContent = message;
}

if (placeId && placeId.length <= 120) {
  place = readPlace(placeId);
  if (place && Number.isFinite(Number(place.latitude)) && Number.isFinite(Number(place.longitude))) render();
  else fail("Este cadastro não está mais disponível nesta sessão. Volte ao guia, atualize a categoria e tente novamente.");
} else {
  fail("O identificador do estabelecimento é inválido.");
}

elements.favorite.addEventListener("click", () => {
  const result = favorites.toggle(place.id, place);
  renderFavorite();
  showToast(result.persisted
    ? result.saved ? "Local adicionado aos favoritos." : "Local removido dos favoritos."
    : "A alteração foi feita, mas não pôde ser salva neste navegador.");
});

elements.itinerary.addEventListener("click", () => {
  const result = itinerary.add(place.id, place);
  if (!result.added) {
    showToast("Este local já está no seu roteiro.");
    return;
  }
  renderItinerary();
  showToast(result.persisted ? "Local adicionado ao roteiro." : "Não foi possível salvar o roteiro neste navegador.");
});
