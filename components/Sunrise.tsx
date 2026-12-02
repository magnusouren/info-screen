"use client";

import { SunHorizonIcon as SunHorizon } from "@phosphor-icons/react";
import type { SunriseData } from "@/lib/types/sunrise";
import { getCoordsFast } from "@/lib/geolocation";
import { fetchJson, useCachedFetch } from "@/lib/useCachedFetch";

export default function Sunrise() {
  const { data } = useCachedFetch<SunriseData>(
    "sunrise",
    async () => {
      const coords = await getCoordsFast();
      const qs = coords ? `?lat=${coords.lat}&lon=${coords.lon}` : "";
      return fetchJson<SunriseData>(`/api/sunrise${qs}`);
    },
    { interval: 6 * 60 * 60 * 1000, maxStale: 24 * 60 * 60 * 1000, locationDependent: true },
  );

  if (!data) return null;

  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1">
        <SunHorizon size={11} weight="light" />{data.sunrise}
      </span>
      <span className="flex items-center gap-1 opacity-60">
        <SunHorizon size={11} weight="light" className="rotate-180" />{data.sunset}
      </span>
    </div>
  );
}
