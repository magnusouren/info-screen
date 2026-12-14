import { config } from "@/lib/config";
import { osloDate, osloHour } from "@/lib/elvia";

/**
 * Hva én kWh strøm kostet en gitt dag (YYYY-MM-DD, Oslo), i kroner inkl. mva:
 * Norgespris + påslag fra strømleverandøren.
 */
export function powerPricePerKWh(date: string): number {
  const { norgespris, markupOreInclVat, vat } = config.electricity.cost;
  let ore: number = norgespris[0].ore;
  for (const p of norgespris) if (p.from <= date) ore = p.ore;
  return (ore * (1 + vat) + markupOreInclVat) / 100;
}

/** Nettleie per kWh (energiledd + elavgift + Energifondet) for timen som starter `start`. */
export function gridPricePerKWh(start: Date): number {
  const { energyDayOre, energyNightOre, dayHours, taxesOre } = config.electricity.cost.grid;
  const weekday = new Date(`${osloDate(start)}T12:00:00Z`).getUTCDay(); // 0 = søndag
  const hour = osloHour(start);
  const isDay = weekday >= 1 && weekday <= 5 && hour >= dayHours.from && hour < dayHours.to;
  return ((isDay ? energyDayOre : energyNightOre) + taxesOre) / 100;
}

export interface CostParts {
  /** Strøm: Norgespris + påslag. */
  power: number;
  /** Nettleie: energiledd + avgifter. */
  grid: number;
}

/** Variabel kostnad i kroner inkl. mva for en måleverdi. */
export function costOf(p: { start: string; kWh: number }): CostParts {
  const start = new Date(p.start);
  return {
    power: p.kWh * powerPricePerKWh(osloDate(start)),
    grid: p.kWh * gridPricePerKWh(start),
  };
}

/** Faste beløp per måned (fastbeløp hos leverandøren + fastledd i nettleien), kr inkl. mva. */
export const monthlyFixed = (): number =>
  config.electricity.cost.monthlyFeeKr + config.electricity.cost.grid.fixedKr;

/**
 * De faste beløpene fordelt på dagene i måneden datoen (YYYY-MM-DD) hører til,
 * slik Fjordkraft viser kostnad per dag (219 kr / 31 dager i desember).
 * Fastbeløpet hører til strømmen, fastleddet til nettleien.
 */
export function dailyFixed(date: string): CostParts {
  const [y, m] = date.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    power: config.electricity.cost.monthlyFeeKr / daysInMonth,
    grid: config.electricity.cost.grid.fixedKr / daysInMonth,
  };
}
