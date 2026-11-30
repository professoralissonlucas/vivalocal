const DEFAULT_CENTER = [-25.4284, -49.2733];
const DEFAULT_ZOOM = 12;
let itineraryMap;
let detailMap;
let nearbyMap;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function markerIcon(label, category = "") {
  const categoryClasses = {
    Restaurantes: "map-pin--restaurant",
    Bares: "map-pin--bar",
    "Baladas e casas noturnas": "map-pin--nightlife",
    Hospedagens: "map-pin--lodging"
  };
  const categoryClass = categoryClasses[category] || "";
  return window.L.divIcon({
    className: "",
    html: `<span class="map-pin ${categoryClass}"><span>${escapeHtml(label)}</span></span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 28],
    popupAnchor: [0, -26]
  });
}

function addPlaceMarker(map, place, label) {
  return window.L.marker([place.latitude, place.longitude], { icon: markerIcon(label, place.categoria) })
    .addTo(map)
    .bindPopup(`<strong>${escapeHtml(place.nome)}</strong><br>${escapeHtml(place.endereco)}`);
}

function bindNearbyPopup(marker, place) {
  const content = document.createElement("div");
  content.className = "nearby-map-popup";
  const image = place.imagens?.[0];
  if (image && /^https?:\/\//i.test(image)) {
    const photo = document.createElement("img");
    photo.src = image;
    photo.alt = "";
    photo.loading = "lazy";
    content.append(photo);
  }
  const name = document.createElement("strong");
  name.textContent = place.nome;
  const category = document.createElement("span");
  category.textContent = place.categoria;
  const address = document.createElement("p");
  address.textContent = place.endereco;
  const details = document.createElement("a");
  details.href = `./pages/estabelecimento.html?id=${encodeURIComponent(place.id)}`;
  details.dataset.openPlace = place.id;
  details.textContent = "Ver detalhes";
  content.append(name, category, address, details);
  marker.bindPopup(content);
}

export function renderItineraryMap(places, routeGeometry = null) {
  const node = document.getElementById("itinerary-map");
  if (!node || !window.L) return;
  if (itineraryMap) itineraryMap.remove();
  itineraryMap = window.L.map(node, { scrollWheelZoom: false }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(itineraryMap);
  if (routeGeometry) {
    window.L.geoJSON(routeGeometry, { style: { color: "#245c47", weight: 4, opacity: 0.72 } }).addTo(itineraryMap);
  }
  if (places.length) {
    const markers = places.map((place, index) => addPlaceMarker(itineraryMap, place, String(index + 1)));
    if (markers.length === 1) itineraryMap.setView(markers[0].getLatLng(), 14);
    else itineraryMap.fitBounds(window.L.featureGroup(markers).getBounds().pad(0.18), { maxZoom: 14 });
  }
  window.setTimeout(() => itineraryMap.invalidateSize(), 50);
}

export function renderNearbyMap(places, center) {
  const node = document.getElementById("nearby-map");
  if (!node || !window.L) return;
  if (nearbyMap) nearbyMap.remove();
  nearbyMap = window.L.map(node, { scrollWheelZoom: false }).setView([center.latitude, center.longitude], 13);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(nearbyMap);
  const markers = places.map((place, index) => {
    const marker = window.L.marker([place.latitude, place.longitude], { icon: markerIcon(String(index + 1), place.categoria) }).addTo(nearbyMap);
    bindNearbyPopup(marker, place);
    return marker;
  });
  window.L.circleMarker([center.latitude, center.longitude], {
    radius: 8, color: "#fff", weight: 3, fillColor: "#e78859", fillOpacity: 1
  }).addTo(nearbyMap).bindPopup("Localização pesquisada");
  if (markers.length) {
    const bounds = window.L.featureGroup(markers).getBounds().extend([center.latitude, center.longitude]);
    nearbyMap.fitBounds(bounds.pad(0.16), { maxZoom: 14 });
  }
  window.setTimeout(() => nearbyMap.invalidateSize(), 50);
}

export function renderDetailMap(place) {
  const node = document.getElementById("detail-map");
  if (!node || !window.L) return;
  if (detailMap) detailMap.remove();
  detailMap = window.L.map(node, { scrollWheelZoom: false }).setView([place.latitude, place.longitude], 15);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(detailMap);
  addPlaceMarker(detailMap, place, "•");
  window.setTimeout(() => detailMap.invalidateSize(), 100);
}
