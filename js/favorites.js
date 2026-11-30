const STORAGE_KEY = "vivalocal-favorites";
const PLACES_KEY = "vivalocal-favorite-place-snapshots";

function readStoredIds() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value) || value.some((id) => typeof id !== "string")) {
      throw new TypeError("Formato de favoritos inválido.");
    }
    return new Set(value);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      console.warn("Os favoritos salvos não puderam ser lidos e foram reiniciados.", error);
      return new Set();
    }
    console.error("Não foi possível acessar os favoritos salvos.", error);
    return new Set();
  }
}

function readPlaceSnapshots() {
  try {
    const value = JSON.parse(localStorage.getItem(PLACES_KEY) || "{}");
    if (!value || Array.isArray(value) || typeof value !== "object") throw new TypeError("Formato de fichas favoritas inválido.");
    return new Map(Object.entries(value).filter(([id, place]) =>
      typeof id === "string" && place && place.id === id && typeof place.nome === "string"
    ));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      console.warn("Algumas fichas salvas dos favoritos não puderam ser lidas.", error);
      return new Map();
    }
    console.error("Não foi possível acessar as fichas salvas dos favoritos.", error);
    return new Map();
  }
}

export function createFavorites() {
  const ids = readStoredIds();
  const places = readPlaceSnapshots();
  return {
    has: (id) => ids.has(id),
    list: () => [...ids],
    get: (id) => places.get(id) || null,
    toggle(id, place) {
      const wasFavorite = ids.has(id);
      if (wasFavorite) {
        ids.delete(id);
        places.delete(id);
      } else {
        ids.add(id);
        if (place) places.set(id, place);
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
        localStorage.setItem(PLACES_KEY, JSON.stringify(Object.fromEntries(places)));
        return { saved: !wasFavorite, persisted: true };
      } catch (error) {
        console.error("Não foi possível salvar os favoritos no navegador.", error);
        return { saved: !wasFavorite, persisted: false };
      }
    }
  };
}
