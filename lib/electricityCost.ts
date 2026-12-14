import { config } from "@/lib/config";

/**
 * Hva én kWh kostet en gitt dag (YYYY-MM-DD, Oslo), i kroner inkl. mva:
 * Norgespris + påslag fra strømleverandøren. Nettleie og fastbeløp er ikke med.
 */
export function pricePerKWh(date: string): number {
  const { norgespris, markupOreInclVat, vat } = config.electricity.cost;
  let ore: number = norgespris[0].ore;
  for (const p of norgespris) if (p.from <= date) ore = p.ore;
  return (ore * (1 + vat) + markupOreInclVat) / 100;
}

/** Fastbeløp fra strømleverandøren per måned, i kroner inkl. mva. */
export const monthlyFee = (): number => config.electricity.cost.monthlyFeeKr;
