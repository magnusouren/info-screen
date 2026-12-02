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
/** Flytter vi oss mindre enn dette, beholdes lagret posisjon (stabile URL-er
 *  gir også treff i Vercel sin CDN-cache). */
const MOVE_THRESHOLD_M = 500;
/** Hvor ofte vi spør GPS-en på nytt i bakgrunnen. */
const GPS_CHECK_INTERVAL = 5 * 60 * 1000;

let lastGpsCheck = 0;
let gpsCheck: Promise<Coords> | null = null;
const movedListeners = new Set<() => void>();

/** Kalles når en ny GPS-posisjon er mer enn MOVE_THRESHOLD_M fra den lagrede. */
export function onLocationMoved(listener: () => void): () => void {
  movedListeners.add(listener);
  return () => {
    movedListeners.delete(listener);
  };
}

function readStoredCoords(): Coords {
  try {
    const raw = localStorage.getItem(COORDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat: number; lon: number };
    return { lat: parsed.lat, lon: parsed.lon };
  } catch {
    return null;
  }
}

function storeCoords(c: NonNullable<Coords>) {
  try {
    localStorage.setItem(COORDS_KEY, JSON.stringify({ ...c, at: Date.now() }));
  } catch {
    /* ignorer */
  }
}

function distanceMeters(a: NonNullable<Coords>, b: NonNullable<Coords>): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Spør GPS-en (maks én gang per GPS_CHECK_INTERVAL) og oppdaterer lagret
 *  posisjon bare hvis vi har flyttet oss merkbart. */
function checkGps(stored: Coords): Promise<Coords> {
  if (gpsCheck) return gpsCheck;
  if (stored && Date.now() - lastGpsCheck < GPS_CHECK_INTERVAL) {
    return Promise.resolve(stored);
  }
  lastGpsCheck = Date.now();
  gpsCheck = getCoords()
    .then((fresh) => {
      if (!fresh) return stored;
      if (!stored) {
        storeCoords(fresh);
        return fresh;
      }
      if (distanceMeters(stored, fresh) > MOVE_THRESHOLD_M) {
        storeCoords(fresh);
        for (const listener of movedListeners) listener();
        return fresh;
      }
      return stored;
    })
    .finally(() => {
      gpsCheck = null;
    });
  return gpsCheck;
}

/**
 * Posisjon for vær/soloppgang/bysykkel. Svarer umiddelbart med lagret posisjon
 * (som regel hjemme) og sjekker GPS-en i bakgrunnen; har vi flyttet oss mer
 * enn 500 m, lagres ny posisjon og onLocationMoved-lyttere varsles. Første
 * gang, uten lagret posisjon, venter den på GPS-en.
 */
export function getCoordsFast(): Promise<Coords> {
  const stored = readStoredCoords();
  const check = checkGps(stored);
  return stored ? Promise.resolve(stored) : check;
}
