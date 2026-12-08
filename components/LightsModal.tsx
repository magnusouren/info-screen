"use client";

import { useRef, useState } from "react";
import {
  XIcon as X,
  LightbulbIcon as Lightbulb,
  PowerIcon as Power,
} from "@phosphor-icons/react";
import { averageOf, brightnessFill } from "@/lib/colorUtils";
import { groupLights } from "@/lib/lightGroups";
import type { Light } from "@/lib/types/lights";
import { useLights } from "@/lib/useLights";
import GroupTile from "./GroupTile";
import LightTile from "./LightTile";
import Modal from "./Modal";
import Skeleton from "./Skeleton";
import Slider from "./Slider";

type LightPatch = { switch?: "on" | "off"; level?: number; colorTemperature?: number };

function RoomHeader({
  name,
  lights,
  onChange,
}: {
  name: string;
  lights: Light[];
  onChange: (id: string, patch: LightPatch) => void;
}) {
  const dimmable = lights.filter((l) => l.level !== null);

  const liveLevelAvg = averageOf(
    dimmable.filter((l) => l.switch === "on").map((l) => l.level!),
  );
  const [syncedLevelAvg, setSyncedLevelAvg] = useState(liveLevelAvg);
  const [level, setLevel] = useState(liveLevelAvg ?? 50);
  if (liveLevelAvg !== null && liveLevelAvg !== syncedLevelAvg) {
    setSyncedLevelAvg(liveLevelAvg);
    setLevel(liveLevelAvg);
  }

  const anyOn = lights.some((l) => l.switch === "on");
  // Everything off → empty slider; while dragging from off, follow the drag.
  const [offPreview, setOffPreview] = useState<number | null>(null);
  const shownLevel = anyOn ? level : (offPreview ?? 1);
  const toggleAll = () => {
    for (const l of lights) onChange(l.id, { switch: anyOn ? "off" : "on" });
  };

  return (
    <div className="flex items-center gap-3 mb-3">
      <button
        type="button"
        onClick={toggleAll}
        aria-pressed={anyOn}
        aria-label={`Slå ${anyOn ? "av" : "på"} alle lys i ${name}`}
        className={`flex items-center justify-center w-7 h-7 rounded-full border shrink-0 transition-colors ${
          anyOn
            ? "bg-accent/20 border-accent text-accent"
            : "bg-surface border-border text-text-4"
        }`}
      >
        <Lightbulb size={13} weight={anyOn ? "fill" : "light"} />
      </button>

      <div className="text-xs text-text-3 uppercase tracking-widest shrink-0">{name}</div>

      {dimmable.length > 1 && (
        <Slider
          value={shownLevel}
          min={1}
          max={100}
          onChange={(v) => {
            if (!anyOn) setOffPreview(v);
            setLevel(v);
          }}
          onCommit={(next) => {
            setOffPreview(null);
            for (const l of dimmable) onChange(l.id, { switch: "on", level: next });
          }}
          ariaLabel={`Dimme alle lys i ${name}`}
          indicatorColor={brightnessFill(shownLevel)}
          className="flex-1 sm:max-w-40 ml-auto"
        />
      )}
    </div>
  );
}

function RoomSection({
  id,
  name,
  lights,
  onChange,
}: {
  id: string;
  name: string;
  lights: Light[];
  onChange: (id: string, patch: LightPatch) => void;
}) {
  const items = groupLights(lights);

  return (
    <section data-room={id} aria-label={name}>
      {lights.length > 1 ? (
        <RoomHeader name={name} lights={lights} onChange={onChange} />
      ) : (
        <div className="text-xs text-text-3 uppercase tracking-widest mb-3">{name}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 items-start gap-3">
        {items.map((item) =>
          item.kind === "single" ? (
            <LightTile key={item.light.id} light={item.light} onChange={onChange} />
          ) : (
            <GroupTile key={item.id} name={item.name} lights={item.lights} onChange={onChange} />
          ),
        )}
      </div>
    </section>
  );
}

/** Horizontal room picker: tap a room to jump to it; the active chip follows scroll. */
function RoomNav({
  rooms,
  activeId,
  onSelect,
}: {
  rooms: { id: string; name: string; lights: Light[] }[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);

  // Keep the active chip visible inside the bar without scrolling the modal itself.
  const keepVisible = (el: HTMLButtonElement | null, active: boolean) => {
    const bar = barRef.current;
    if (!el || !bar || !active) return;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    if (left < bar.scrollLeft + 16) bar.scrollTo({ left: left - 16, behavior: "smooth" });
    else if (right > bar.scrollLeft + bar.clientWidth - 16)
      bar.scrollTo({ left: right - bar.clientWidth + 16, behavior: "smooth" });
  };

  return (
    <div
      ref={barRef}
      className="relative flex gap-2 overflow-x-auto px-5 py-3 border-b border-border shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {rooms.map((room) => {
        const active = room.id === activeId;
        const anyOn = room.lights.some((l) => l.switch === "on");
        return (
          <button
            key={room.id}
            ref={(el) => keepVisible(el, active)}
            type="button"
            onClick={() => onSelect(room.id)}
            aria-current={active ? "true" : undefined}
            className={`flex items-center gap-2 h-10 px-4 rounded-full border text-xs uppercase tracking-widest whitespace-nowrap shrink-0 transition-colors active:scale-95 ${
              active
                ? "bg-accent/20 border-accent text-accent"
                : "bg-surface border-border text-text-3"
            }`}
          >
            <span
              aria-hidden
              className={`w-1.5 h-1.5 rounded-full ${anyOn ? "bg-accent" : "bg-text-5/40"}`}
            />
            {room.name}
          </button>
        );
      })}
    </div>
  );
}

export default function LightsModal({ onClose }: { onClose: () => void }) {
  const { data, error, connectUrl, setLight } = useLights();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeRoom, setActiveRoom] = useState<string | null>(null);
  // While a tap-triggered smooth scroll runs, don't let the scroll handler flicker the chips.
  const jumpingTo = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const sections = () =>
    Array.from(scrollRef.current?.querySelectorAll<HTMLElement>("[data-room]") ?? []);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (jumpingTo.current) {
      clearTimeout(jumpingTo.current.timer);
      jumpingTo.current.timer = setTimeout(() => (jumpingTo.current = null), 150);
      return;
    }
    const list = sections();
    if (list.length === 0) return;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    let current = list[0];
    if (atBottom) current = list[list.length - 1];
    else {
      for (const s of list) {
        if (s.offsetTop <= el.scrollTop + 24) current = s;
      }
    }
    const id = current.dataset.room ?? null;
    if (id !== activeRoom) setActiveRoom(id);
  };

  const jumpTo = (id: string) => {
    const el = scrollRef.current;
    const target = sections().find((s) => s.dataset.room === id);
    if (!el || !target) return;
    setActiveRoom(id);
    if (jumpingTo.current) clearTimeout(jumpingTo.current.timer);
    jumpingTo.current = { id, timer: setTimeout(() => (jumpingTo.current = null), 150) };
    el.scrollTo({ top: target.offsetTop - 16, behavior: "smooth" });
  };

  const allOff = () => {
    if (!data) return;
    for (const room of data) {
      for (const light of room.lights) {
        if (light.switch === "on") setLight(light.id, { switch: "off" });
      }
    }
  };

  return (
    <Modal onClose={onClose} panelClassName="max-w-2xl h-[80vh]">
      {(close) => (
        <>
          <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
            <div className="flex items-center gap-2 text-text-3 text-xs uppercase tracking-widest">
              <Lightbulb size={13} weight="light" />
              Lys
            </div>
            <div className="flex items-center gap-4">
              {data && data.some((r) => r.lights.some((l) => l.switch === "on")) && (
                <button
                  type="button"
                  onClick={allOff}
                  className="flex items-center gap-1.5 text-text-3 text-xs font-light hover:text-text-2 transition-colors"
                >
                  <Power size={13} weight="light" />
                  Slå av alle
                </button>
              )}
              <button
                onClick={close}
                className="text-text-3 hover:text-text-2 active:scale-90 transition-[color,transform] p-1"
                aria-label="Lukk"
              >
                <X size={20} weight="light" />
              </button>
            </div>
          </div>

          {data && data.length > 1 && (
            <RoomNav rooms={data} activeId={activeRoom ?? data[0].id} onSelect={jumpTo} />
          )}

          <div ref={scrollRef} onScroll={onScroll} className="relative overflow-y-auto flex-1 px-5 py-4">
            {!data ? (
              !error ? (
                <div className="space-y-7">
                  {[0, 1].map((g) => (
                    <div key={g}>
                      <Skeleton className="h-2.5 w-16 mb-3" />
                      <div className="grid grid-cols-1 sm:grid-cols-2 items-start gap-3">
                        {[0, 1].map((i) => (
                          <Skeleton key={i} className="h-40 rounded-2xl" />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : connectUrl ? (
                <div className="text-text-5 text-sm py-4">
                  <a href={connectUrl} className="text-accent underline underline-offset-2">
                    Koble til SmartThings
                  </a>
                </div>
              ) : (
                <div className="text-text-5 text-sm py-4">Lys utilgjengelig</div>
              )
            ) : data.length === 0 ? (
              <div className="text-text-4 text-sm font-light py-4">Fant ingen lys</div>
            ) : (
              <div className="space-y-7">
                {data.map((room) => (
                  <RoomSection
                    key={room.id}
                    id={room.id}
                    name={room.name}
                    lights={room.lights}
                    onChange={setLight}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
