"use client";

import { useMemo, useRef, useState } from "react";
import {
  XIcon as X,
  ThermometerIcon as Thermometer,
} from "@phosphor-icons/react";
import type {
  HistoryPoint,
  HistoryRange,
  InsideHistory,
  InsideRoom,
} from "@/lib/types/inside";
import { fetchJson, useCachedFetch } from "@/lib/useCachedFetch";
import Modal from "./Modal";
import Skeleton from "./Skeleton";

const W = 400;
const padL = 32;
const padR = 10;
const padT = 20;
const padB = 22;
const plotW = W - padL - padR;

const RANGE_LABELS: Record<HistoryRange, string> = {
  "24h": "Siste døgn",
  "7d": "Siste uke",
};

const fmtNum = (v: number, decimals: number) =>
  v.toFixed(decimals).replace(".", ",");

const fmtTime = (t: number, range: HistoryRange) => {
  const d = new Date(t);
  const time = d.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
  if (range === "24h") return `Kl. ${time}`;
  const day = d.toLocaleDateString("nb-NO", { weekday: "short", day: "numeric", month: "short" });
  return `${day} ${time}`;
};

/** Nærmeste faktiske måling i tid. */
function nearestPoint(points: HistoryPoint[], t: number): HistoryPoint | null {
  let best: HistoryPoint | null = null;
  for (const p of points) {
    if (!best || Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
  }
  return best;
}

/**
 * Myk kurve gjennom punktene (monoton kubisk interpolasjon, Fritsch–Carlson):
 * går aldri over eller under nabopunktene, så den viser ingen topper eller
 * bunner som ikke ble målt.
 */
function smoothPath(pts: [number, number][]): string {
  const n = pts.length;
  if (n === 0) return "";
  const f = (v: number) => v.toFixed(1);
  if (n === 1) return `M${f(pts[0][0])},${f(pts[0][1])}`;

  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0] || 1e-6;
    slope[i] = (pts[i + 1][1] - pts[i][1]) / dx[i];
  }
  const m: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  m[n - 1] = slope[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / slope[i];
    const b = m[i + 1] / slope[i];
    const s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      m[i] = tau * a * slope[i];
      m[i + 1] = tau * b * slope[i];
    }
  }

  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = dx[i] / 3;
    d += `C${f(x0 + h)},${f(y0 + m[i] * h)} ${f(x1 - h)},${f(y1 - m[i + 1] * h)} ${f(x1)},${f(y1)}`;
  }
  return d;
}

function niceStep(span: number, targetTicks: number, steps: number[]): number {
  for (const s of steps) if (span / s <= targetTicks) return s;
  return steps[steps.length - 1];
}

function xTicks(from: number, to: number, range: HistoryRange) {
  const ticks: { t: number; label: string }[] = [];
  if (range === "24h") {
    const d = new Date(from);
    d.setMinutes(0, 0, 0);
    d.setHours(Math.ceil((d.getHours() + 1) / 6) * 6);
    for (let t = d.getTime(); t <= to; t += 6 * 3600_000) {
      ticks.push({ t, label: String(new Date(t).getHours()).padStart(2, "0") });
    }
  } else {
    const d = new Date(from);
    d.setHours(24, 0, 0, 0);
    for (let t = d.getTime(); t <= to; t += 24 * 3600_000) {
      ticks.push({
        t,
        label: new Date(t).toLocaleDateString("nb-NO", { weekday: "short" }).replace(".", ""),
      });
    }
  }
  return ticks;
}

function HistoryChart({
  points,
  from,
  to,
  range,
  unit,
  decimals,
  height,
  steps,
}: {
  points: HistoryPoint[];
  from: number;
  to: number;
  range: HistoryRange;
  unit: string;
  decimals: number;
  height: number;
  steps: number[];
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverT, setHoverT] = useState<number | null>(null);
  const H = height;
  const plotH = H - padT - padB;

  // Første synlige punkt starter ved første måling — vi vet ikke verdien før.
  const start = points.length ? Math.max(from, points[0][0]) : from;

  const { yMin, yMax, yTickVals } = useMemo(() => {
    const vals = points.map((p) => p[1]);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    const step = niceStep(Math.max(hi - lo, 0.1), 4, steps);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    if (hi - lo < step * 2) {
      lo -= step;
      hi += step;
    }
    const ticks: number[] = [];
    for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
    return { yMin: lo, yMax: hi, yTickVals: ticks };
  }, [points, steps]);

  const x = (t: number) => padL + ((t - from) / (to - from)) * plotW;
  const y = (v: number) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  // Kurven går gjennom målingene og fortsetter flatt frem til nå, siden
  // sensoren bare rapporterer når verdien endrer seg.
  const path = useMemo(() => {
    const screen = points
      .filter((p) => p[0] >= from)
      .map(([t, v]) => [x(t), y(v)] as [number, number]);
    if (!screen.length) return "";
    return `${smoothPath(screen)}H${x(to).toFixed(1)}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, from, to, yMin, yMax, plotH]);

  const areaPath = path
    ? `${path}V${(padT + plotH).toFixed(1)}H${x(start).toFixed(1)}Z`
    : "";

  const hover = hoverT !== null ? nearestPoint(points, hoverT) : null;

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * W;
    const t = from + ((vx - padL) / plotW) * (to - from);
    setHoverT(Math.min(to, Math.max(start, t)));
  };

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto select-none touch-pan-y"
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setHoverT(null)}
      >
        {yTickVals.map((v) => (
          <g key={v}>
            <line
              x1={padL}
              y1={y(v)}
              x2={W - padR}
              y2={y(v)}
              className="stroke-border"
              strokeWidth="0.5"
            />
            <text x={padL - 6} y={y(v) + 3} className="fill-text-3" fontSize="9" textAnchor="end">
              {fmtNum(v, Number.isInteger(v) ? 0 : 1)}
            </text>
          </g>
        ))}

        {xTicks(from, to, range).map(({ t, label }) => (
          <g key={t}>
            <line
              x1={x(t)}
              y1={padT}
              x2={x(t)}
              y2={padT + plotH}
              className="stroke-border"
              strokeWidth="0.5"
              strokeDasharray="2 3"
            />
            <text x={x(t)} y={H - 6} className="fill-text-3" fontSize="9" textAnchor="middle">
              {label}
            </text>
          </g>
        ))}

        <text x={padL - 6} y={padT - 9} className="fill-text-4" fontSize="8" textAnchor="end">
          {unit}
        </text>

        <path d={areaPath} className="fill-text-2" fillOpacity="0.06" />
        <path
          d={path}
          className="stroke-text-2"
          fill="none"
          strokeWidth="1.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />

        {hover && (
          <g pointerEvents="none">
            <line
              x1={x(hover[0])}
              y1={padT}
              x2={x(hover[0])}
              y2={padT + plotH}
              className="stroke-text-4"
              strokeWidth="0.75"
            />
            <circle cx={x(hover[0])} cy={y(hover[1])} r="3" className="fill-highlight" />
          </g>
        )}
      </svg>

      {hover && (
        <div
          className="absolute pointer-events-none -translate-x-1/2 -translate-y-full -mt-2"
          style={{
            left: `${Math.min(85, Math.max(15, (x(hover[0]) / W) * 100))}%`,
            top: `${(y(hover[1]) / H) * 100}%`,
          }}
        >
          <div className="bg-bg border border-border-strong rounded-md px-3 py-1.5 shadow-xl whitespace-nowrap">
            <div className="text-text-3 text-[10px] uppercase tracking-widest">
              {fmtTime(hover[0], range)}
            </div>
            <div className="text-text text-lg font-thin tabular-nums">
              {fmtNum(hover[1], decimals)}
              <span className="text-text-3 text-xs ml-0.5">{unit}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-text-3 text-[10px] uppercase tracking-widest">{label}</div>
      <div className="text-text text-xl font-thin tabular-nums">{value}</div>
    </div>
  );
}

export default function SensorHistoryModal({
  room,
  onClose,
}: {
  room: InsideRoom;
  onClose: () => void;
}) {
  const [range, setRange] = useState<HistoryRange>("24h");
  const { data, error } = useCachedFetch<InsideHistory>(
    `inside-history:${room.id}:${range}`,
    () =>
      fetchJson<InsideHistory>(
        `/api/inside/history?deviceId=${encodeURIComponent(room.id)}&range=${range}`
      ),
    { interval: 5 * 60 * 1000, maxStale: 60 * 60 * 1000 }
  );

  const temps = data?.temperature ?? [];
  const hums = data?.humidity ?? [];
  const tempVals = temps.map((p) => p[1]);
  const fmtT = (v: number) => `${fmtNum(v, 1)}°`;

  return (
    <Modal onClose={onClose} panelClassName="max-w-2xl max-h-[85vh]">
      {(close) => (
        <>
          <div className="flex items-start justify-between p-5 border-b border-border">
            <div>
              <div className="flex items-center gap-1 text-text-3 text-xs font-light">
                <Thermometer size={11} weight="light" />
                <span>Inne · {room.name}</span>
              </div>
              <div className="text-text-2 text-sm font-light mt-0.5">
                {RANGE_LABELS[range]}
              </div>
            </div>
            <div className="flex items-center gap-3 -mt-1">
              <div className="flex rounded-lg border border-border p-0.5 text-xs">
                {(Object.keys(RANGE_LABELS) as HistoryRange[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      r === range ? "bg-surface-2 text-text" : "text-text-3 hover:text-text-2"
                    }`}
                  >
                    {r === "24h" ? "Døgn" : "Uke"}
                  </button>
                ))}
              </div>
              <button
                onClick={close}
                className="text-text-3 hover:text-text-2 active:scale-90 transition-[color,transform] -mr-1 p-1"
                aria-label="Lukk"
              >
                <X size={20} weight="light" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto flex-1 p-5 space-y-6">
            {!data ? (
              error ? (
                <div className="text-text-4 text-sm">Kunne ikke hente historikk</div>
              ) : (
                <div className="space-y-3">
                  <div className="flex gap-8">
                    <Skeleton className="h-10 w-16" />
                    <Skeleton className="h-10 w-16" />
                    <Skeleton className="h-10 w-16" />
                  </div>
                  <Skeleton className="h-44 w-full" />
                </div>
              )
            ) : temps.length === 0 ? (
              <div className="text-text-4 text-sm">
                Ingen målinger i perioden ennå
              </div>
            ) : (
              <>
                <div className="flex gap-8">
                  {/* Historikken kan henge litt etter; bruk live-verdien. */}
                  <Stat
                    label="Nå"
                    value={fmtT(room.temperature ?? tempVals[tempVals.length - 1])}
                  />
                  <Stat label="Laveste" value={fmtT(Math.min(...tempVals))} />
                  <Stat label="Høyeste" value={fmtT(Math.max(...tempVals))} />
                </div>

                <div>
                  <div className="text-text-3 text-xs uppercase tracking-widest mb-2">
                    Temperatur
                  </div>
                  <HistoryChart
                    points={temps}
                    from={data.from}
                    to={data.to}
                    range={range}
                    unit="°C"
                    decimals={1}
                    height={200}
                    steps={[0.5, 1, 2, 5]}
                  />
                </div>

                {hums.length > 0 && (
                  <div>
                    <div className="text-text-3 text-xs uppercase tracking-widest mb-2">
                      Luftfuktighet
                    </div>
                    <HistoryChart
                      points={hums}
                      from={data.from}
                      to={data.to}
                      range={range}
                      unit="%"
                      decimals={0}
                      height={130}
                      steps={[2, 5, 10, 20]}
                    />
                  </div>
                )}

                {temps[0][0] > data.from + 60 * 60 * 1000 && (
                  <div className="text-text-4 text-xs font-light">
                    Målinger finnes fra {fmtTime(temps[0][0], "7d")}.
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
