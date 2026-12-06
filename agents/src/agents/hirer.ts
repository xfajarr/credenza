import type { Spread } from "@credenza/shared";

/** The hirer's whole policy: hire whoever is cheapest to insure. Ties go to the first name. */
export function pickCheapest(spreads: Spread[]): string {
  if (spreads.length === 0) throw new Error("no providers to pick from");
  const sorted = [...spreads].sort((a, b) => a.bps - b.bps || a.provider.localeCompare(b.provider));
  return sorted[0]!.provider;
}
