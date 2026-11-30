const STORAGE_KEY = "vivalocal-itinerary";
const PLACES_KEY = "vivalocal-itinerary-place-snapshots";

function readStoredIds() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value) || value.some((id) => typeof id !== "string")) {
      throw new TypeError("Formato de roteiro inválido.");
    }
    return value;
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      console.warn("O roteiro salvo não pôde ser lido e foi reiniciado.", error);
      return [];
    }
    console.error("Não foi possível acessar o roteiro salvo.", error);
    return [];
  }
}

function readPlaceSnapshots() {
  try {
    const value = JSON.parse(localStorage.getItem(PLACES_KEY) || "{}");
    if (!value || Array.isArray(value) || typeof value !== "object") throw new TypeError("Formato de fichas do roteiro inválido.");
    return new Map(Object.entries(value).filter(([id, place]) =>
      typeof id === "string" && place && place.id === id && typeof place.nome === "string"
    ));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      console.warn("Algumas fichas salvas do roteiro não puderam ser lidas.", error);
      return new Map();
    }
    console.error("Não foi possível acessar as fichas salvas do roteiro.", error);
    return new Map();
  }
}

export function createItinerary() {
  let ids = [...new Set(readStoredIds())];
  const places = readPlaceSnapshots();
  const persist = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
      localStorage.setItem(PLACES_KEY, JSON.stringify(Object.fromEntries(places)));
      return true;
    } catch (error) {
      console.error("Não foi possível salvar o roteiro no navegador.", error);
      return false;
    }
  };
  return {
    list: () => [...ids],
    has: (id) => ids.includes(id),
    get: (id) => places.get(id) || null,
    add(id, place) {
      if (ids.includes(id)) return { added: false, persisted: true };
      ids.push(id);
      if (place) places.set(id, place);
      return { added: true, persisted: persist() };
    },
    remove(id) {
      ids = ids.filter((item) => item !== id);
      places.delete(id);
      return persist();
    },
    move(id, offset) {
      const index = ids.indexOf(id);
      const nextIndex = index + offset;
      if (index < 0 || nextIndex < 0 || nextIndex >= ids.length) return false;
      [ids[index], ids[nextIndex]] = [ids[nextIndex], ids[index]];
      return persist();
    }
  };
}
