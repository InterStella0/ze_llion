import { tierOf } from "./pixel/tiers";
import { t } from "./language";

/** How a correct answer is described, by the points of its tier. */
export function lightOf(rarity: number): string {
  return t().dive.tiers[tierOf(rarity)]!;
}

export function formatMeters(meters: number): string {
  return t().meters(meters);
}
