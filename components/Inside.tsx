"use client";

import { useState } from "react";
import {
  HouseIcon as House,
  DropIcon as Drop,
} from "@phosphor-icons/react";
import type { InsideData, InsideRoom } from "@/lib/types/inside";
import { fetchJson, useCachedFetch } from "@/lib/useCachedFetch";
import SensorHistoryModal from "./SensorHistoryModal";
import Skeleton from "./Skeleton";

function formatTemp(t: number | null): string {
  return t === null ? "–" : `${t.toFixed(1).replace(".", ",")}°`;
}

export default function Inside() {
  const { data, error } = useCachedFetch<InsideData>(
    "inside",
    () => fetchJson<InsideData>("/api/inside"),
    { interval: 5 * 60 * 1000, maxStale: 60 * 60 * 1000 },
  );
  const [openRoom, setOpenRoom] = useState<InsideRoom | null>(null);

  return (
    <div>
      <div className="flex items-center gap-2 text-xs text-text-3 uppercase tracking-widest mb-2">
        <House size={13} weight="light" />
        Inne
      </div>

      {!data ? (
        error ? (
          <div className="text-text-5 text-sm">Sensorer utilgjengelig</div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="flex flex-col gap-2 rounded-xl px-4 py-3 border border-border bg-surface/40"
              >
                <Skeleton className="h-3 w-14" />
                <Skeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
        )
      ) : data.rooms.length === 0 ? (
        <div className="text-text-5 text-sm">Ingen sensorer funnet</div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {data.rooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => setOpenRoom(room)}
              className="min-w-0 text-left cursor-pointer rounded-xl px-4 py-3 border border-border bg-surface/40 hover:bg-surface/70 active:scale-[0.98] transition-[background-color,transform]"
              aria-label={`Vis historikk for ${room.name}`}
            >
              <div className="text-text-3 text-sm font-light truncate">
                {room.name}
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-3xl font-thin text-text tabular-nums">
                  {formatTemp(room.temperature)}
                </span>
                {room.humidity !== null && (
                  <span className="flex items-center gap-1 text-text-2 text-lg font-light tabular-nums shrink-0">
                    <Drop size={16} weight="light" />
                    {room.humidity}%
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {openRoom && (
        <SensorHistoryModal
          room={openRoom}
          onClose={() => setOpenRoom(null)}
        />
      )}
    </div>
  );
}
