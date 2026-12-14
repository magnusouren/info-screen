"use client";

import { useEffect, useState } from "react";
import {
  XIcon as X,
  LightningIcon as Lightning,
  CaretLeftIcon as CaretLeft,
  CaretRightIcon as CaretRight,
} from "@phosphor-icons/react";
import type {
  ConsumptionBar,
  ConsumptionHistory,
  ConsumptionPeriod,
} from "@/lib/types/consumption";
import Modal from "./Modal";
import Skeleton from "./Skeleton";

const PERIODS: { id: ConsumptionPeriod; label: string }[] = [
  { id: "day", label: "Dag" },
  { id: "week", label: "Uke" },
  { id: "month", label: "Måned" },
];

// Svar hentes én gang per periode mens siden er åpen; serveren cacher også.
const memo = new Map<string, { data: ConsumptionHistory; at: number }>();
const MEMO_TTL = 5 * 60 * 1000;

const kWh = (v: number, digits = 1) =>
  v.toLocaleString("no-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const kr = (v: number) => {
  const digits = v < 10 ? 2 : 0;
  return v.toLocaleString("no-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

const utc = (date: string) => new Date(`${date}T12:00:00Z`);

function isoWeek(date: string) {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
}

function periodLabel(data: ConsumptionHistory) {
  const fmt = (date: string, opts: Intl.DateTimeFormatOptions) =>
    utc(date).toLocaleDateString("no-NO", { ...opts, timeZone: "UTC" });

  if (data.period === "day") {
    if (data.offset === 0) return { title: "I dag", sub: fmt(data.from, { weekday: "long", day: "numeric", month: "long" }) };
    if (data.offset === -1) return { title: "I går", sub: fmt(data.from, { weekday: "long", day: "numeric", month: "long" }) };
    return { title: fmt(data.from, { weekday: "long", day: "numeric", month: "long" }), sub: fmt(data.from, { year: "numeric" }) };
  }
  if (data.period === "week") {
    const last = new Date(utc(data.to).getTime() - 86400000).toISOString().slice(0, 10);
    return {
      title: data.offset === 0 ? "Denne uken" : `Uke ${isoWeek(data.from)}`,
      sub: `${fmt(data.from, { day: "numeric", month: "short" })} – ${fmt(last, { day: "numeric", month: "short" })}`,
    };
  }
  return {
    title: fmt(data.from, { month: "long" }),
    sub: data.offset === 0 ? "Denne måneden" : fmt(data.from, { year: "numeric" }),
  };
}

const W = 400;
const H = 190;
const padL = 32;
const padR = 8;
const padT = 22;
const padB = 22;
const plotW = W - padL - padR;
const plotH = H - padT - padB;

function niceMax(v: number) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * pow >= v) return step * pow;
  }
  return 10 * pow;
}

function showTick(period: ConsumptionPeriod, i: number) {
  if (period === "day") return i % 3 === 0;
  if (period === "week") return true;
  return i === 0 || (i + 1) % 5 === 0;
}

function BarChart({
  bars,
  period,
  highlight,
}: {
  bars: ConsumptionBar[];
  period: ConsumptionPeriod;
  highlight: number | null;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const yMax = niceMax(Math.max(...bars.map((b) => b.kWh ?? 0)));
  const barW = plotW / bars.length;
  const gap = bars.length > 24 ? 2 : 3;
  const innerW = Math.max(barW - gap, 1);
  const digits = period === "day" ? 2 : 1;
  const yTicks = [0, yMax / 2, yMax];

  const tip =
    selected !== null && bars[selected]
      ? {
          leftPct: ((padL + selected * barW + barW / 2) / W) * 100,
          topPct:
            ((padT + plotH - ((bars[selected].kWh ?? 0) / yMax) * plotH) / H) * 100,
          bar: bars[selected],
        }
      : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none">
        {yTicks.map((v) => {
          const y = padT + plotH - (v / yMax) * plotH;
          return (
            <g key={v}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} className="stroke-border" strokeWidth="0.5" />
              <text x={padL - 6} y={y + 3} className="fill-text-3" fontSize="9" textAnchor="end">
                {kWh(v, v % 1 === 0 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {bars.map((b, i) => {
          const h = ((b.kWh ?? 0) / yMax) * plotH;
          const cls =
            i === selected ? "fill-highlight" : i === highlight ? "fill-text-3" : "fill-text-4";
          return b.kWh === null ? null : (
            <rect
              key={`bar-${i}`}
              x={padL + i * barW + gap / 2}
              y={padT + plotH - h}
              width={innerW}
              height={Math.max(h, 1)}
              rx="1"
              className={`${cls} transition-colors`}
            />
          );
        })}

        {bars.map((b, i) => (
          <rect
            key={`hit-${i}`}
            x={padL + i * barW}
            y={padT}
            width={barW}
            height={plotH}
            fill="transparent"
            className={b.kWh === null ? undefined : "cursor-pointer"}
            onPointerEnter={(e) => e.pointerType === "mouse" && b.kWh !== null && setSelected(i)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setSelected(null)}
            onClick={() => b.kWh !== null && setSelected((prev) => (prev === i ? null : i))}
          />
        ))}

        {bars.map((b, i) =>
          showTick(period, i) ? (
            <text
              key={`x-${i}`}
              x={padL + i * barW + barW / 2}
              y={H - 6}
              className="fill-text-3"
              fontSize="9"
              textAnchor="middle"
            >
              {b.label}
            </text>
          ) : null
        )}

        <text x={padL - 6} y={padT - 12} className="fill-text-4" fontSize="8" textAnchor="end">
          kWh
        </text>
      </svg>

      {tip && (
        <div
          className="absolute pointer-events-none -translate-x-1/2 -translate-y-full -mt-2"
          style={{ left: `${Math.min(Math.max(tip.leftPct, 15), 85)}%`, top: `${tip.topPct}%` }}
        >
          <div className="bg-bg border border-border-strong rounded-md px-3 py-2 shadow-xl whitespace-nowrap">
            <div className="text-text-3 text-[10px] uppercase tracking-widest">{tip.bar.title}</div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-text text-xl font-thin tabular-nums">
                {kWh(tip.bar.kWh ?? 0, digits)}
              </span>
              <span className="text-text-3 text-[10px]">kWh</span>
            </div>
            {tip.bar.NOK != null && (
              <div className="text-text-3 text-xs tabular-nums">{kr(tip.bar.NOK)} kr</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ConsumptionModal({ onClose }: { onClose: () => void }) {
  const [period, setPeriod] = useState<ConsumptionPeriod>("day");
  const [offset, setOffset] = useState(0);
  // Siste periode som er hentet; vises (dempet) mens neste lastes.
  const [lastKey, setLastKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const key = `${period}:${offset}`;
  const data = memo.get(key)?.data ?? (lastKey ? memo.get(lastKey)?.data : undefined) ?? null;
  const loading = !data || `${data.period}:${data.offset}` !== key;
  const error = errorKey === key;

  useEffect(() => {
    const hit = memo.get(key);
    if (hit && Date.now() - hit.at < MEMO_TTL) return;
    const controller = new AbortController();
    fetch(`/api/consumption/history?period=${period}&offset=${offset}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<ConsumptionHistory>;
      })
      .then((d) => {
        memo.set(key, { data: d, at: Date.now() });
        setLastKey(key);
        setErrorKey(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setErrorKey(key);
      });
    return () => controller.abort();
  }, [key, period, offset]);

  const label = data ? periodLabel(data) : null;
  const withData = data?.bars.filter((b) => b.kWh !== null).length ?? 0;
  const highlight =
    data && data.offset === 0
      ? data.bars.reduce((last, b, i) => (b.kWh !== null ? i : last), -1)
      : null;

  return (
    <Modal onClose={onClose} panelClassName="max-w-3xl max-h-[85vh]">
      {(close) => (
        <>
          <div className="flex items-start justify-between p-5 border-b border-border">
            <div>
              <div className="flex items-center gap-1 text-text-3 text-xs font-light">
                <Lightning size={11} weight="light" />
                <span>Strømforbruk · Elvia</span>
              </div>
              <div className="text-text-2 text-sm font-light mt-0.5">Faktisk forbruk fra måleren</div>
            </div>
            <button
              onClick={close}
              className="text-text-3 hover:text-text-2 active:scale-90 transition-[color,transform] -mr-1 -mt-1 p-1"
              aria-label="Lukk"
            >
              <X size={20} weight="light" />
            </button>
          </div>

          <div className="overflow-y-auto flex-1 p-5 space-y-5">
            <div className="flex items-center gap-3">
              <div role="tablist" className="flex rounded-lg border border-border p-0.5 text-sm">
                {PERIODS.map((p) => (
                  <button
                    key={p.id}
                    role="tab"
                    aria-selected={period === p.id}
                    onClick={() => {
                      setPeriod(p.id);
                      setOffset(0);
                    }}
                    className={`px-3 py-1 rounded-md transition-colors ${
                      period === p.id
                        ? "bg-surface-2 text-text"
                        : "text-text-3 hover:text-text-2"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 ml-auto">
                <button
                  onClick={() => setOffset((o) => o - 1)}
                  className="p-1.5 rounded-md text-text-3 hover:text-text-2 hover:bg-surface-2 transition-colors"
                  aria-label="Forrige periode"
                >
                  <CaretLeft size={16} weight="light" />
                </button>
                <button
                  onClick={() => setOffset((o) => Math.min(0, o + 1))}
                  disabled={offset === 0}
                  className="p-1.5 rounded-md text-text-3 enabled:hover:text-text-2 enabled:hover:bg-surface-2 disabled:text-text-5 transition-colors"
                  aria-label="Neste periode"
                >
                  <CaretRight size={16} weight="light" />
                </button>
              </div>
            </div>

            {error && loading ? (
              <div className="text-text-5 text-sm">Kunne ikke hente forbruk</div>
            ) : !data ? (
              <div className="space-y-3">
                <Skeleton className="h-8 w-40" />
                <Skeleton className="h-40 w-full" />
              </div>
            ) : (
              <div className={`transition-opacity ${loading ? "opacity-40" : ""}`}>
                <div className="flex items-end justify-between gap-4 mb-4">
                  <div>
                    <div className="text-text-2 text-lg font-light first-letter:uppercase">
                      {label?.title}
                    </div>
                    <div className="text-text-4 text-xs first-letter:uppercase">{label?.sub}</div>
                  </div>
                  <div className="text-right">
                    <div className="flex items-baseline gap-1 justify-end">
                      <span className="text-text text-3xl font-thin tabular-nums">
                        {kWh(data.totalKWh)}
                      </span>
                      <span className="text-text-3 text-xs">kWh</span>
                    </div>
                    {data.totalNOK != null && (
                      <div className="text-text-2 text-sm tabular-nums">≈ {kr(data.totalNOK)} kr</div>
                    )}
                    {data.period !== "day" && withData > 0 && (
                      <div className="text-text-4 text-xs tabular-nums">
                        Snitt {kWh(data.totalKWh / withData)} kWh/dag
                      </div>
                    )}
                  </div>
                </div>
                {withData === 0 ? (
                  <div className="text-text-5 text-sm py-10 text-center">Ingen måleverdier ennå</div>
                ) : (
                  <BarChart
                    key={`${data.period}:${data.from}`}
                    bars={data.bars}
                    period={data.period}
                    highlight={highlight}
                  />
                )}
                {data.powerNOK != null && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-text-4 text-xs tabular-nums mt-3">
                    <span>Strøm {kr(data.powerNOK)} kr</span>
                    <span>Nettleie og avgifter {kr(data.gridNOK)} kr</span>
                    {data.fixedNOK > 0 && <span>Faste beløp {kr(data.fixedNOK)} kr</span>}
                    <span className="text-text-5">Inkl. mva, med Norgespris</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
