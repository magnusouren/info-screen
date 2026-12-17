import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { getAccessToken } from "@/lib/smartthingsAuth";
import type { InsideData, InsideRoom } from "@/lib/types/inside";

const API_BASE = "https://api.smartthings.com/v1";
const CONNECT_URL = "/api/smartthings/authorize";

interface SmartThingsDevice {
  deviceId: string;
  label?: string;
  name?: string;
  roomId?: string;
  components?: { capabilities?: { id: string }[] }[];
}

interface Reading {
  value?: number;
  timestamp?: string;
}

interface DeviceStatus {
  components?: {
    main?: {
      temperatureMeasurement?: { temperature?: Reading };
      relativeHumidityMeasurement?: { humidity?: Reading };
      battery?: { battery?: Reading };
    };
  };
}

function isTemperatureSensor(device: SmartThingsDevice): boolean {
  return (device.components ?? []).some((c) =>
    (c.capabilities ?? []).some((cap) => cap.id === "temperatureMeasurement")
  );
}

// Romnavn fra config, ellers device-labelen uten "Sensor "-prefiks.
function roomName(device: SmartThingsDevice): string {
  const fromConfig = device.roomId
    ? config.smartThings.rooms[device.roomId]
    : undefined;
  if (fromConfig) return fromConfig;
  const label = device.label ?? device.name ?? "Sensor";
  return label.replace(/^sensor\s+/i, "") || label;
}

function round1(n: number | undefined): number | null {
  return typeof n === "number" ? Math.round(n * 10) / 10 : null;
}

async function fetchInside(token: string): Promise<InsideData> {
  const headers = { Authorization: `Bearer ${token}` };

  const devicesRes = await fetch(`${API_BASE}/devices`, {
    headers,
    cache: "no-store",
  });
  if (!devicesRes.ok) throw new Error(`SmartThings svarte ${devicesRes.status}`);
  const devicesJson = (await devicesRes.json()) as { items?: SmartThingsDevice[] };
  const sensors = (devicesJson.items ?? []).filter(isTemperatureSensor);

  const rooms: InsideRoom[] = await Promise.all(
    sensors.map(async (device) => {
      const statusRes = await fetch(
        `${API_BASE}/devices/${device.deviceId}/status`,
        { headers, cache: "no-store" }
      );
      const status: DeviceStatus | null = statusRes.ok
        ? await statusRes.json()
        : null;
      const main = status?.components?.main;
      const temp = main?.temperatureMeasurement?.temperature;
      const hum = main?.relativeHumidityMeasurement?.humidity;
      return {
        id: device.deviceId,
        name: roomName(device),
        temperature: round1(temp?.value),
        humidity: typeof hum?.value === "number" ? Math.round(hum.value) : null,
        battery: main?.battery?.battery?.value ?? null,
        updatedAt: temp?.timestamp ?? null,
      };
    })
  );

  // Samme rekkefølge som rommene i config (Stue før Soverom osv.).
  const order = Object.values(config.smartThings.rooms);
  const rank = (name: string) => {
    const i = order.indexOf(name);
    return i === -1 ? order.length : i;
  };
  rooms.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));

  return { rooms };
}

export async function GET() {
  const token = await getAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: "SmartThings er ikke tilkoblet", connectUrl: CONNECT_URL },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const data = await fetchInside(token);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("Kunne ikke hente sensorer fra SmartThings:", detail);
    return NextResponse.json(
      { error: "Kunne ikke hente sensorer fra SmartThings", detail },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
