import { NextResponse } from "next/server";
import { elviaMeterValueToken } from "@/lib/env";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import type { ConsumptionData, ConsumptionPoint } from "@/lib/types/consumption";

// Elvia MeterValue API: https://www.elvia.no/smart-forbruk/alt-om-din-strommaler/slik-gjor-du-det-aktivering-og-bruk-av-elvias-metervalueapi/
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

let cache: { data: ConsumptionData; fetchedAt: number } | null = null;
// Elvia oppdaterer omtrent én gang i timen.
const CACHE_TTL = 15 * 60 * 1000;
const PRIVATE_HEADERS = { "Cache-Control": "private, max-age=900" };
const ERROR_HEADERS = { "Cache-Control": "no-store" };

/** Datoen (YYYY-MM-DD) i Oslo for et tidspunkt. */
function osloDate(d: Date): string {
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });
}

/** Midnatt i Oslo for en dato (YYYY-MM-DD) som RFC3339 med riktig offset. */
function osloMidnight(date: string): string {
  const noon = new Date(`${date}T12:00:00Z`);
  const offset =
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Oslo",
      timeZoneName: "longOffset",
    })
      .formatToParts(noon)
      .find((p) => p.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00";
  return `${date}T00:00:00${offset}`;
}

export async function GET() {
  if (!elviaMeterValueToken) {
    return NextResponse.json(
      { error: "ELVIA_METERVALUE_TOKEN er ikke satt" },
      { status: 503, headers: ERROR_HEADERS }
    );
  }

  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL) {
    return NextResponse.json(cache.data, { headers: PRIVATE_HEADERS });
  }

  try {
    const now = new Date();
    const today = osloDate(now);
    const yesterday = osloDate(new Date(now.getTime() - 24 * 3600 * 1000));

    const url = new URL(API_URL);
    // Fra den 1. i måneden, men minst fra i går (så «i går» virker også den 1.).
    const monthStart = `${today.slice(0, 7)}-01`;
    const from = monthStart < yesterday ? monthStart : yesterday;
    url.searchParams.set("startTime", osloMidnight(from));
    // endTime utelates: Elvia bruker da siste hele time.

    const res = await fetchWithTimeout(url.toString(), {
      headers: { Authorization: `Bearer ${elviaMeterValueToken}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Elvia svarte ${res.status}`);
    const body = (await res.json()) as ElviaResponse;

    // Summer alle målepunkter per periode (vanligvis bare ett).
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
    const all = [...byStart.values()].sort(
      (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()
    );

    let todayKWh = 0;
    let yesterdayKWh = 0;
    let monthKWh = 0;
    const points: ConsumptionPoint[] = [];
    for (const p of all) {
      const day = osloDate(new Date(p.start));
      if (day >= monthStart) monthKWh += p.kWh;
      if (day === today) todayKWh += p.kWh;
      else if (day === yesterday) yesterdayKWh += p.kWh;
      // Bare i går og i dag sendes til klienten; måneden blir bare en sum.
      if (day >= yesterday) points.push(p);
    }

    const data: ConsumptionData = {
      points,
      todayKWh,
      yesterdayKWh,
      monthKWh,
      lastEnd: all.at(-1)?.end ?? null,
    };
    cache = { data, fetchedAt: Date.now() };
    return NextResponse.json(data, { headers: PRIVATE_HEADERS });
  } catch {
    if (cache) return NextResponse.json(cache.data, { headers: PRIVATE_HEADERS });
    return NextResponse.json(
      { error: "Kunne ikke hente strømforbruk" },
      { status: 503, headers: ERROR_HEADERS }
    );
  }
}
