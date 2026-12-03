import { NextResponse, type NextRequest } from "next/server";
import { getAccessToken } from "@/lib/smartthingsAuth";
import type {
  HistoryPoint,
  HistoryRange,
  InsideHistory,
} from "@/lib/types/inside";

const API_BASE = "https://api.smartthings.com/v1";
const CONNECT_URL = "/api/smartthings/authorize";
const PAGE_SIZE = 200;
// Sikring mot evig paging hvis en sensor plutselig rapporterer veldig ofte.
const MAX_PAGES = 15;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RANGES: Record<HistoryRange, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

interface HistoryEvent {
  epoch: number;
  hash: number;
  attribute?: string;
  value?: unknown;
}

interface HistoryPage {
  items?: HistoryEvent[];
  _links?: { next?: { href?: string } };
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function fetchHistory(
  token: string,
  deviceId: string,
  range: HistoryRange
): Promise<InsideHistory> {
  const headers = { Authorization: `Bearer ${token}` };
  const to = Date.now();
  const from = to - RANGES[range];

  const deviceRes = await fetch(`${API_BASE}/devices/${deviceId}`, {
    headers,
    cache: "no-store",
  });
  if (!deviceRes.ok) throw new Error(`SmartThings svarte ${deviceRes.status}`);
  const { locationId } = (await deviceRes.json()) as { locationId?: string };
  if (!locationId) throw new Error("Enheten mangler locationId");

  const temperature: HistoryPoint[] = [];
  const humidity: HistoryPoint[] = [];

  // Historikken kommer nyeste først; bla bakover til vi passerer `from`.
  let before: { epoch: string; hash: string } | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      locationId,
      deviceId,
      limit: String(PAGE_SIZE),
      oldestFirst: "false",
    });
    if (before) {
      params.set("pagingBeforeEpoch", before.epoch);
      params.set("pagingBeforeHash", before.hash);
    }
    const res = await fetch(`${API_BASE}/history/devices?${params}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`SmartThings historikk svarte ${res.status}`);
    const data = (await res.json()) as HistoryPage;
    const items = data.items ?? [];

    let reachedStart = false;
    for (const ev of items) {
      if (ev.epoch < from) {
        reachedStart = true;
        break;
      }
      if (typeof ev.value !== "number") continue;
      if (ev.attribute === "temperature") temperature.push([ev.epoch, ev.value]);
      else if (ev.attribute === "humidity") humidity.push([ev.epoch, ev.value]);
    }

    const nextHref = data._links?.next?.href;
    if (reachedStart || items.length === 0 || !nextHref) break;
    const next = new URL(nextHref).searchParams;
    const epoch = next.get("pagingBeforeEpoch");
    const hash = next.get("pagingBeforeHash");
    if (!epoch || !hash) break;
    before = { epoch, hash };
  }

  temperature.reverse();
  humidity.reverse();
  return { deviceId, range, from, to, temperature, humidity };
}

export async function GET(request: NextRequest) {
  const deviceId = request.nextUrl.searchParams.get("deviceId") ?? "";
  const rangeParam = request.nextUrl.searchParams.get("range") ?? "24h";
  if (!UUID_RE.test(deviceId)) return json({ error: "Ugyldig deviceId" }, 400);
  if (!(rangeParam in RANGES)) return json({ error: "Ugyldig range" }, 400);
  const range = rangeParam as HistoryRange;

  const token = await getAccessToken();
  if (!token) {
    return json(
      { error: "SmartThings er ikke tilkoblet", connectUrl: CONNECT_URL },
      503
    );
  }

  try {
    return json(await fetchHistory(token, deviceId, range));
  } catch {
    return json({ error: "Kunne ikke hente historikk fra SmartThings" }, 502);
  }
}
