import { config } from "@/lib/config";

/**
 * Hva én kWh kostet en gitt dag (YYYY-MM-DD, Oslo), i kroner inkl. mva:
 * Norgespris + påslag fra strømleverandøren. Nettleie er ikke med.
 */
export function pricePerKWh(date: string): number {
  const { norgespris, markupOre, vat } = config.electricity.cost;
  let ore: number = norgespris[0].ore;
  for (const p of norgespris) if (p.from <= date) ore = p.ore;
  return ((ore + markupOre) / 100) * (1 + vat);
}
