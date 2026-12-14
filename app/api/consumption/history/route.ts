import { NextResponse, type NextRequest } from "next/server";
import { elviaMeterValueToken } from "@/lib/env";
import { addDays, addMonths, fetchConsumption, osloDate, osloHour } from "@/lib/elvia";
import { costOf, dailyFixed } from "@/lib/electricityCost";
import type {
  ConsumptionBar,
  ConsumptionHistory,
  ConsumptionPeriod,
} from "@/lib/types/consumption";

const PERIODS: ConsumptionPeriod[] = ["day", "week", "month"];
// Elvia gir maks 3 år tilbake i tid.
const MAX_BACK = { day: 3 * 366, week: 3 * 53, month: 36 } as const;

// Pågående perioder endres hver time; avsluttede perioder endres nesten aldri.
const CURRENT_TTL = 15 * 60 * 1000;
const PAST_TTL = 12 * 60 * 60 * 1000;
const MAX_ENTRIES = 50;
const cache = new Map<string, { data: ConsumptionHistory; fetchedAt: number; ttl: number }>();
const ERROR_HEADERS = { "Cache-Control": "no-store" };

function range(period: ConsumptionPeriod, offset: number, today: string) {
  if (period === "day") {
    const from = addDays(today, offset);
    return { from, to: addDays(from, 1) };
  }
  if (period === "week") {
    // ISO-uke: mandag–søndag.
    const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const from = addDays(today, -weekday + offset * 7);
    return { from, to: addDays(from, 7) };
  }
  const from = addMonths(`${today.slice(0, 7)}-01`, offset);
  return { from, to: addMonths(from, 1) };
}

const dayTitle = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("no-NO", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export async function GET(request: NextRequest) {
  if (!elviaMeterValueToken) {
    return NextResponse.json(
      { error: "ELVIA_METERVALUE_TOKEN er ikke satt" },
      { status: 503, headers: ERROR_HEADERS }
    );
  }

  const periodParam = request.nextUrl.searchParams.get("period") as ConsumptionPeriod;
  const period = PERIODS.includes(periodParam) ? periodParam : "day";
  const offsetParam = Math.trunc(Number(request.nextUrl.searchParams.get("offset") ?? 0));
  const offset = Number.isFinite(offsetParam)
    ? Math.min(0, Math.max(-MAX_BACK[period], offsetParam))
    : 0;

  const now = new Date();
  const today = osloDate(now);
  const { from, to } = range(period, offset, today);
  const key = `${period}:${from}`;

  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt < hit.ttl) {
    return NextResponse.json(hit.data, { headers: { "Cache-Control": "private, no-cache" } });
  }

  try {
    // For en pågående periode lar vi Elvia velge slutten (siste hele time).
    const ongoing = to > today;
    const points = await fetchConsumption(from, ongoing ? undefined : to);

    let powerNOK = 0;
    let gridNOK = 0;
    const addFixed = (day: string, bar?: ConsumptionBar) => {
      const f = dailyFixed(day);
      powerNOK += f.power;
      gridNOK += f.grid;
      if (bar) bar.NOK = (bar.NOK ?? 0) + f.power + f.grid;
    };
    const add = (bar: ConsumptionBar, p: (typeof points)[number]) => {
      const c = costOf(p);
      bar.kWh = (bar.kWh ?? 0) + p.kWh;
      bar.NOK = (bar.NOK ?? 0) + c.power + c.grid;
      powerNOK += c.power;
      gridNOK += c.grid;
    };

    let bars: ConsumptionBar[];
    if (period === "day") {
      bars = Array.from({ length: 24 }, (_, h) => ({
        label: String(h).padStart(2, "0"),
        title: `Kl. ${String(h).padStart(2, "0")}–${String((h + 1) % 24).padStart(2, "0")}`,
        kWh: null,
        NOK: null,
      }));
      for (const p of points) {
        const start = new Date(p.start);
        if (osloDate(start) !== from) continue;
        add(bars[osloHour(start)], p);
      }
    } else {
      const index = new Map<string, ConsumptionBar>();
      bars = [];
      for (let d = from; d < to; d = addDays(d, 1)) {
        const label =
          period === "week"
            ? new Date(`${d}T12:00:00Z`)
                .toLocaleDateString("no-NO", { weekday: "short", timeZone: "UTC" })
                .replace(".", "")
            : String(Number(d.slice(8)));
        const bar: ConsumptionBar = { label, title: dayTitle(d), kWh: null, NOK: null };
        index.set(d, bar);
        bars.push(bar);
      }
      for (const p of points) {
        const bar = index.get(osloDate(new Date(p.start)));
        if (bar) add(bar, p);
      }
      // Faste beløp fordeles per dag med måleverdier og tas med i dagens stolpe.
      for (const [day, bar] of index) {
        if (bar.kWh === null) continue;
        addFixed(day, bar);
      }
    }
    // For én dag tas dagens andel med i summen, men ikke i timestolpene.
    if (period === "day" && bars.some((b) => b.kWh !== null)) addFixed(from);

    const data: ConsumptionHistory = {
      period,
      offset,
      from,
      to,
      totalKWh: bars.reduce((sum, b) => sum + (b.kWh ?? 0), 0),
      totalNOK: powerNOK + gridNOK,
      powerNOK,
      gridNOK,
      bars,
    };

    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(key, { data, fetchedAt: Date.now(), ttl: ongoing ? CURRENT_TTL : PAST_TTL });
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-cache" } });
  } catch {
    if (hit) return NextResponse.json(hit.data, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json(
      { error: "Kunne ikke hente strømforbruk" },
      { status: 503, headers: ERROR_HEADERS }
    );
  }
}
