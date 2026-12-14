export interface ConsumptionPoint {
  /** ISO-tidspunkt (RFC3339) for starten av perioden. */
  start: string;
  end: string;
  kWh: number;
}

export interface ConsumptionData {
  /** Målerverdier fra midnatt i går (norsk tid) og frem til siste time Elvia har. */
  points: ConsumptionPoint[];
  todayKWh: number;
  yesterdayKWh: number;
  /** Slutten av siste måleverdi, eller null hvis det ikke finnes data ennå. */
  lastEnd: string | null;
}
