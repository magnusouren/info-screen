import { NextResponse } from "next/server";
import { elviaMeterValueToken } from "@/lib/env";
import { fetchConsumption, osloDate } from "@/lib/elvia";
import { costOf, monthlyFixed } from "@/lib/electricityCost";
import type { ConsumptionData, ConsumptionPoint } from "@/lib/types/consumption";

let cache: { data: ConsumptionData; fetchedAt: number } | null = null;
// Elvia oppdaterer omtrent én gang i timen.
const CACHE_TTL = 15 * 60 * 1000;
// Ikke la nettleseren lagre svaret: da vises gamle svar etter en oppdatering
// av formatet. Serveren mellomlagrer selv, så Elvia får ikke flere kall.
const PRIVATE_HEADERS = { "Cache-Control": "private, no-cache" };
const ERROR_HEADERS = { "Cache-Control": "no-store" };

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

    // Fra den 1. i måneden, men minst fra i går (så «i går» virker også den 1.).
    const monthStart = `${today.slice(0, 7)}-01`;
    const all = await fetchConsumption(monthStart < yesterday ? monthStart : yesterday);

    let todayKWh = 0;
    let yesterdayKWh = 0;
    let monthKWh = 0;
    let todayNOK = 0;
    let yesterdayNOK = 0;
    let monthNOK = 0;
    const points: ConsumptionPoint[] = [];
    for (const p of all) {
      const day = osloDate(new Date(p.start));
      const { power, grid } = costOf(p);
      const nok = power + grid;
      if (day >= monthStart) {
        monthKWh += p.kWh;
        monthNOK += nok;
      }
      if (day === today) {
        todayKWh += p.kWh;
        todayNOK += nok;
      } else if (day === yesterday) {
        yesterdayKWh += p.kWh;
        yesterdayNOK += nok;
      }
      // Bare i går og i dag sendes til klienten; måneden blir bare en sum.
      if (day >= yesterday) points.push(p);
    }

    const data: ConsumptionData = {
      points,
      todayKWh,
      yesterdayKWh,
      monthKWh,
      todayNOK,
      yesterdayNOK,
      monthNOK: monthNOK + monthlyFixed(),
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
