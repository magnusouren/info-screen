// Elvia MeterValue API (faktisk forbruk fra AMS-måleren). Bare på serveren.
// https://www.elvia.no/smart-forbruk/alt-om-din-strommaler/slik-gjor-du-det-aktivering-og-bruk-av-elvias-metervalueapi/
import { elviaMeterValueToken } from "@/lib/env";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import type { ConsumptionPoint } from "@/lib/types/consumption";

const API_URL = "https://elvia.azure-api.net/customer/metervalues/api/v1/metervalues";

interface ElviaTimeSeries {
  startTime: string;
  endTime: string;
  value: number;
  uom: string;
  production: boolean;
  verified: boolean;
}

interface ElviaResponse {
  meteringpoints: {
    meteringPointId: string;
    metervalue: { resolutionMinutes: number; timeSeries: ElviaTimeSeries[] };
  }[];
}

/** Datoen (YYYY-MM-DD) i Oslo for et tidspunkt. */
export function osloDate(d: Date): string {
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });
}

/** Timen (0–23) i Oslo for et tidspunkt. */
export function osloHour(d: Date): number {
  return Number(
    d.toLocaleTimeString("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Oslo" })
  );
}

/** Midnatt i Oslo for en dato (YYYY-MM-DD) som RFC3339 med riktig offset. */
export function osloMidnight(date: string): string {
  // Offset ved 00:00 UTC samme dato = offset ved midnatt i Oslo (omstilling skjer kl. 01 UTC).
  const atMidnight = new Date(`${date}T00:00:00Z`);
  const offset =
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Oslo",
      timeZoneName: "longOffset",
    })
      .formatToParts(atMidnight)
      .find((p) => p.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00";
  return `${date}T00:00:00${offset}`;
}

/** Legg til dager på en dato (YYYY-MM-DD). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Legg til måneder på den 1. i en måned (YYYY-MM-01). */
export function addMonths(monthStart: string, months: number): string {
  const d = new Date(`${monthStart}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months, 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Henter forbruk (ikke produksjon) fra og med `from` til `to` (datoer i Oslo,
 * `to` eksklusiv). Uten `to` bruker Elvia siste hele time. Summerer alle
 * målepunkter per periode og sorterer etter tid.
 */
export async function fetchConsumption(from: string, to?: string): Promise<ConsumptionPoint[]> {
  if (!elviaMeterValueToken) throw new Error("ELVIA_METERVALUE_TOKEN er ikke satt");

  const url = new URL(API_URL);
  url.searchParams.set("startTime", osloMidnight(from));
  if (to) url.searchParams.set("endTime", osloMidnight(to));

  const res = await fetchWithTimeout(
    url.toString(),
    { headers: { Authorization: `Bearer ${elviaMeterValueToken}` }, cache: "no-store" },
    15000
  );
  if (!res.ok) throw new Error(`Elvia svarte ${res.status}`);
  const body = (await res.json()) as ElviaResponse;

  const byStart = new Map<string, ConsumptionPoint>();
  for (const mp of body.meteringpoints ?? []) {
    for (const ts of mp.metervalue?.timeSeries ?? []) {
      if (ts.production) continue;
      const key = new Date(ts.startTime).toISOString();
      const prev = byStart.get(key);
      if (prev) prev.kWh += ts.value;
      else byStart.set(key, { start: ts.startTime, end: ts.endTime, kWh: ts.value });
    }
  }
  return [...byStart.values()].sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()
  );
}
