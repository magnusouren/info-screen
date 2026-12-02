export type Coords = { lat: number; lon: number } | null;

export function getCoords(): Promise<Coords> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => {
        console.warn(`Geolocation error (${err.code}): ${err.message}`);
        resolve(null);
      },
      { timeout: 20000, maximumAge: 60 * 60 * 1000, enableHighAccuracy: false }
    );
  });
}

const COORDS_KEY = "coords:v1";
const COORDS_MAX_AGE = 24 * 60 * 60 * 1000;

/**
 * Som getCoords, men svarer umiddelbart med sist kjente posisjon hvis vi har
 * en (og oppdaterer den i bakgrunnen) — så vær/bysykkel ikke må vente på GPS
 * hver gang siden åpnes.
 */
export function getCoordsFast(): Promise<Coords> {
  let cached: Coords = null;
  try {
    const raw = localStorage.getItem(COORDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { lat: number; lon: number; at: number };
      if (Date.now() - parsed.at < COORDS_MAX_AGE) cached = { lat: parsed.lat, lon: parsed.lon };
    }
  } catch {
    /* ignorer */
  }

  const fresh = getCoords().then((c) => {
    if (c) {
      try {
        localStorage.setItem(COORDS_KEY, JSON.stringify({ ...c, at: Date.now() }));
      } catch {
        /* ignorer */
      }
    }
    return c ?? cached;
  });

  return cached ? Promise.resolve(cached) : fresh;
}
