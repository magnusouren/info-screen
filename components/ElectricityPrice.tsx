"use client";

import { useState } from "react";
import { fetchJson, useCachedFetch } from "@/lib/useCachedFetch";
import {
  LightningIcon as Lightning,
  LightbulbIcon as Lightbulb,
} from "@phosphor-icons/react";
import type { PricesData, HourlyPrice } from "@/lib/types/prices";
import type { ConsumptionData } from "@/lib/types/consumption";
import { config } from "@/lib/config";
import PriceChartModal from "./PriceChartModal";
import ConsumptionModal from "./ConsumptionModal";
import Skeleton from "./Skeleton";

const oslo = (iso: string) =>
  new Date(iso).toLocaleTimeString("no-NO", {
    hour: "2-digit",
    timeZone: "Europe/Oslo",
  });

const toOre = (nok: number) => Math.round(nok * 100);

function summarize(prices: HourlyPrice[]) {
  let min = prices[0];
  let max = prices[0];
  let sum = 0;
  for (const p of prices) {
    if (p.NOK_per_kWh < min.NOK_per_kWh) min = p;
    if (p.NOK_per_kWh > max.NOK_per_kWh) max = p;
    sum += p.NOK_per_kWh;
  }
  return {
    avg: toOre(sum / prices.length),
    min: { ore: toOre(min.NOK_per_kWh), hour: oslo(min.time_start) },
    max: { ore: toOre(max.NOK_per_kWh), hour: oslo(max.time_start) },
  };
}

function buildTip(
  today: HourlyPrice[],
  tomorrow: HourlyPrice[] | null,
  now: Date
): { text: string; ore: number } | null {
  const merged = [...today, ...(tomorrow ?? [])];
  const upcoming = merged.filter(
    (p) => new Date(p.time_end).getTime() > now.getTime()
  );
  if (upcoming.length === 0) return null;

  let cheapest = upcoming[0];
  for (const p of upcoming) {
    if (p.NOK_per_kWh < cheapest.NOK_per_kWh) cheapest = p;
  }

  const start = new Date(cheapest.time_start);
  const ore = toOre(cheapest.NOK_per_kWh);
  const hour = oslo(cheapest.time_start);
  const hoursAway = Math.round((start.getTime() - now.getTime()) / 3600000);

  if (hoursAway <= 0) return { text: "Strømmen er billig nå", ore };
  if (hoursAway === 1) return { text: `Billigst om 1 time (kl. ${hour})`, ore };
  if (hoursAway <= 6)
    return { text: `Billigst om ${hoursAway} timer (kl. ${hour})`, ore };

  const sameDay =
    start.toLocaleDateString("no-NO", { timeZone: "Europe/Oslo" }) ===
    now.toLocaleDateString("no-NO", { timeZone: "Europe/Oslo" });
  const dayHint = sameDay ? "" : "i morgen ";
  return { text: `Billigst ${dayHint}kl. ${hour}`, ore };
}

function PriceRowsSkeleton() {
  return (
    <ul className="space-y-1.5">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex items-center gap-2">
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-8 ml-auto" />
        </li>
      ))}
    </ul>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <li className="flex items-baseline gap-2 text-sm font-light">
      <span className="text-text-3 w-14">{label}</span>
      <span className="text-text-2 tabular-nums ml-auto">{value}</span>
      <span className="text-text-4 text-xs">øre</span>
    </li>
  );
}

const kWh = (v: number) =>
  v.toLocaleString("no-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Kroner: øre-presisjon for små beløp, hele kroner ellers. */
const kr = (v: number) => {
  const digits = v < 10 ? 2 : 0;
  return v.toLocaleString("no-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

function Consumption({ data, onOpen }: { data: ConsumptionData; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="block text-left w-full rounded-lg -mx-2 px-2 pb-1 mt-2 pt-2 cursor-pointer hover:bg-surface/40 transition-colors border-t border-border"
      aria-label="Vis strømforbruk"
    >
      <div className="flex items-baseline text-[11px] text-text-4 uppercase tracking-widest mb-1">
        Forbruk
        {data.lastEnd && (
          <span className="ml-auto normal-case tracking-normal">
            til kl. {oslo(data.lastEnd)}
          </span>
        )}
      </div>
      <ul className="space-y-1">
        <KWhRow label="I dag" value={data.todayKWh} nok={data.todayNOK} />
        <KWhRow label="I går" value={data.yesterdayKWh} nok={data.yesterdayNOK} />
        {data.monthKWh != null && (
          <KWhRow
            label={new Date().toLocaleDateString("no-NO", {
              month: "long",
              timeZone: "Europe/Oslo",
            })}
            value={data.monthKWh}
            nok={data.monthNOK}
          />
        )}
      </ul>
    </button>
  );
}

function KWhRow({ label, value, nok }: { label: string; value: number; nok?: number }) {
  return (
    <li className="flex items-baseline gap-2 text-sm font-light">
      <span className="text-text-3 w-14 first-letter:uppercase">{label}</span>
      <span className="text-text-2 tabular-nums ml-auto">{kWh(value)}</span>
      <span className="text-text-4 text-xs">kWh</span>
      {nok != null && (
        <>
          <span className="text-text-2 tabular-nums w-12 text-right">{kr(nok)}</span>
          <span className="text-text-4 text-xs">kr</span>
        </>
      )}
    </li>
  );
}

export default function ElectricityPrice() {
  const { data, error } = useCachedFetch<PricesData>(
    "prices",
    () => fetchJson<PricesData>("/api/prices"),
    { interval: 60 * 60 * 1000, maxStale: 12 * 60 * 60 * 1000 },
  );
  // Faktisk forbruk fra Elvia. Feiler stille (f.eks. når tokenet ikke er satt).
  const { data: consumption } = useCachedFetch<ConsumptionData>(
    // v2: svaret har fått kroner (todayNOK osv.); eldre lagrede svar uten dem forkastes.
    "consumption:v2",
    () => fetchJson<ConsumptionData>("/api/consumption"),
    { interval: 15 * 60 * 1000, maxStale: 6 * 60 * 60 * 1000 },
  );
  const [open, setOpen] = useState(false);
  const [consumptionOpen, setConsumptionOpen] = useState(false);

  const currentPrice = data?.today
    ? toOre(data.today[new Date().getHours()]?.NOK_per_kWh ?? 0)
    : null;

  const today = data?.today ? summarize(data.today) : null;
  const tip = data?.today ? buildTip(data.today, data.tomorrow, new Date()) : null;

  const clickable = !!data;

  return (
    <>
      <button
        type="button"
        onClick={() => clickable && setOpen(true)}
        disabled={!clickable}
        className="text-left w-full rounded-lg -mx-2 -my-1 px-2 py-1 enabled:cursor-pointer enabled:hover:bg-surface/40 transition-colors"
        aria-label="Vis strømprisgraf"
      >
        <div className="flex items-center gap-2 text-xs text-text-3 uppercase tracking-widest mb-2">
          <Lightning size={13} weight="light" />
          Strøm
        </div>

        {!data ? (
          error ? (
            <div className="text-text-5 text-sm">Strømpris utilgjengelig</div>
          ) : (
            <PriceRowsSkeleton />
          )
        ) : (
          <>
            {today && (
              <ul className="space-y-1">
                <Row label="Nå" value={currentPrice ?? today.avg} />
                <Row label="Snitt" value={today.avg} />
                <Row label="Lavest" value={today.min.ore} />
                <Row label="Høyest" value={today.max.ore} />
              </ul>
            )}

            {tip && (
              <div className="flex items-center gap-1.5 text-accent/80 text-xs font-light mt-2">
                <Lightbulb size={12} weight="light" />
                <span>
                  {tip.text}
                  <span className="text-accent/50 ml-1 tabular-nums">
                    {tip.ore} øre
                  </span>
                </span>
              </div>
            )}
          </>
        )}
      </button>
      {consumption && (
        <Consumption data={consumption} onOpen={() => setConsumptionOpen(true)} />
      )}
      {open && data && (
        <PriceChartModal
          data={data}
          priceArea={config.electricity.priceArea}
          onClose={() => setOpen(false)}
        />
      )}
      {consumptionOpen && <ConsumptionModal onClose={() => setConsumptionOpen(false)} />}
    </>
  );
}
