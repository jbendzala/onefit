import type { Nutrients, ResultItem } from "./types";

export const zero = (): Nutrients => ({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, salt_g: 0 });

/** Grams × per-100 g. Runs on every slider move, so no network call. */
export function totals(items: ResultItem[]): Nutrients {
  const t = zero();
  for (const it of items) {
    if (!it.food) continue;
    for (const k of Object.keys(t) as (keyof Nutrients)[]) t[k] += (it.food.per100g[k] * it.grams) / 100;
  }
  return t;
}

export const totalGrams = (items: ResultItem[]) => items.reduce((s, i) => s + i.grams, 0);
