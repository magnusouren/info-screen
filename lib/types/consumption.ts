export interface ConsumptionPoint {
  /** ISO-tidspunkt (RFC3339) for starten av perioden. */
  start: string;
  end: string;
  kWh: number;
}

export interface ConsumptionData {
  /** Målerverdier per time fra midnatt i går (norsk tid) og frem til siste time Elvia har. */
  points: ConsumptionPoint[];
  todayKWh: number;
  yesterdayKWh: number;
  /** Sum fra den 1. i inneværende måned (norsk tid) til siste måleverdi. */
  monthKWh: number;
  /** Kostnad i kroner inkl. mva (Norgespris + påslag, uten nettleie). monthNOK inkluderer fastbeløpet. */
  todayNOK: number;
  yesterdayNOK: number;
  monthNOK: number;
  /** Slutten av siste måleverdi, eller null hvis det ikke finnes data ennå. */
  lastEnd: string | null;
}

export type ConsumptionPeriod = "day" | "week" | "month";

export interface ConsumptionBar {
  /** Kort etikett for x-aksen: time («07») for dag, ukedag («man») for uke, dato («14») for måned. */
  label: string;
  /** Lengre etikett til verktøytips, f.eks. «Kl. 07–08» eller «man. 14. des.». */
  title: string;
  /** null = ingen måleverdi ennå (fremtid eller ikke levert av Elvia). */
  kWh: number | null;
  /** Kostnad i kroner inkl. mva, null når kWh er null. */
  NOK: number | null;
}

export interface ConsumptionHistory {
  period: ConsumptionPeriod;
  /** 0 = denne dagen/uken/måneden, -1 = forrige osv. */
  offset: number;
  /** Første dag i perioden (YYYY-MM-DD) og første dag etter (eksklusiv). */
  from: string;
  to: string;
  totalKWh: number;
  /** Inkluderer feeNOK. */
  totalNOK: number;
  /** Fastbeløp fra strømleverandøren som er med i totalNOK (bare for måneder). */
  feeNOK: number;
  bars: ConsumptionBar[];
}
