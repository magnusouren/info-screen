export interface InsideRoom {
  id: string;
  name: string;
  temperature: number | null;
  humidity: number | null;
  battery: number | null;
  updatedAt: string | null;
}

export interface InsideData {
  rooms: InsideRoom[];
}

export type HistoryRange = "24h" | "7d";

/** [epoch ms, verdi], eldste først. */
export type HistoryPoint = [number, number];

export interface InsideHistory {
  deviceId: string;
  range: HistoryRange;
  from: number;
  to: number;
  temperature: HistoryPoint[];
  humidity: HistoryPoint[];
}
