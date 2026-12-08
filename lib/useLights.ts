import type { LightsData } from "@/lib/types/lights";
import {
  fetchSmartThings,
  mutate,
  revalidate,
  SmartThingsError,
  useCachedFetch,
} from "@/lib/useCachedFetch";

type Patch = { switch?: "on" | "off"; level?: number; colorTemperature?: number };

const KEY = "lights";

async function send(deviceId: string, patch: Patch) {
  const res = await fetch("/api/lights", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceId, ...patch }),
  });
  if (!res.ok) throw new Error();
}

/** Hent lysene på nytt nå, f.eks. etter at en scene har endret dem. */
export function refreshLights() {
  return revalidate(KEY, true);
}

/** Lys per rom fra SmartThings. Hovedskjermen og lys-modalen deler samme
 *  cache, så en endring ett sted vises umiddelbart det andre. */
export function useLights() {
  const { data, error: fetchError, refresh } = useCachedFetch<LightsData>(
    KEY,
    () => fetchSmartThings<LightsData>("/api/lights"),
    { interval: 15 * 1000 },
  );
  const error = fetchError !== null;
  const connectUrl = fetchError instanceof SmartThingsError ? fetchError.connectUrl : null;

  const setLight = (deviceId: string, patch: Patch) => {
    mutate<LightsData>(KEY, (prev) =>
      prev
        ? prev.map((room) => ({
            ...room,
            lights: room.lights.map((l) =>
              l.id === deviceId
                ? {
                    ...l,
                    switch: patch.switch ?? l.switch,
                    level: patch.level ?? l.level,
                    colorTemperature: patch.colorTemperature ?? l.colorTemperature,
                  }
                : l
            ),
          }))
        : prev
    );
    // Feilet kommandoen, hent faktisk tilstand så UI-et ikke viser noe som ikke skjedde.
    send(deviceId, patch).catch(() => refresh());
  };

  return { data, error, connectUrl, setLight };
}
