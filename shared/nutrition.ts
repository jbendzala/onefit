import { foodSimilarity, type Named } from "./match.ts";

export const NUTRIENT_KEYS = ["kcal", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugar_g", "salt_g"] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number>;

export interface FoodEntry extends Named {
  id: string;
  name: string;
  name_cs: string;
  aliases?: string[];
  per100g: Nutrients;
  source: string;
}

export const zeroNutrients = (): Nutrients =>
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Nutrients;

export function findFood(item: Named, db: readonly FoodEntry[], minScore = 0.55): { food: FoodEntry; score: number } | null {
  let best: { food: FoodEntry; score: number } | null = null;
  for (const food of db) {
    const score = foodSimilarity(item, food);
    if (score >= minScore && (!best || score > best.score)) best = { food, score };
  }
  return best;
}

export function scale(per100g: Nutrients, grams: number): Nutrients {
  const f = grams / 100;
  return Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, per100g[k] * f])) as Nutrients;
}

export interface TotalsResult {
  totals: Nutrients;
  /** Items with no DB match (counted via fallback if they have one, else 0). */
  unmapped: string[];
}

/** Fills nutrients the estimate doesn't carry (sugar, salt) with 0. */
export const fromPartial = (p: Partial<Nutrients>): Nutrients => ({ ...zeroNutrients(), ...p });

/**
 * Grams × per-100 g values. DB match first, then the item's own fallback (the model's estimate).
 * Pure and fast, so the app can call it on every slider move.
 */
export function computeTotals(
  items: ReadonlyArray<Named & { grams: number; fallback?: Partial<Nutrients> | null }>,
  db: readonly FoodEntry[],
): TotalsResult {
  const totals = zeroNutrients();
  const unmapped: string[] = [];
  for (const it of items) {
    const hit = findFood(it, db);
    const per100 = hit ? hit.food.per100g : it.fallback ? fromPartial(it.fallback) : null;
    if (!hit) unmapped.push(it.name);
    if (!per100) continue;
    const n = scale(per100, it.grams);
    for (const k of NUTRIENT_KEYS) totals[k] += n[k];
  }
  return { totals, unmapped };
}
