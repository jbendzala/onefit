import type { EditItem, Nutrients, ResultItem } from "./types";

export const zero = (): Nutrients => ({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, salt_g: 0 });

/** DB value first, then the model's estimate. */
export const per100gOf = (it: ResultItem): Nutrients | null => it.food?.per100g ?? it.per100g_ai ?? null;

/** Grams × per-100 g. Runs on every slider move, so no network call. */
export function totals(items: Array<{ grams: number; per100g: Nutrients | null }>): Nutrients {
  const t = zero();
  for (const it of items) {
    if (!it.per100g) continue;
    for (const k of Object.keys(t) as (keyof Nutrients)[]) t[k] += ((it.per100g[k] ?? 0) * it.grams) / 100;
  }
  return t;
}

export const resultTotals = (items: ResultItem[]) => totals(items.map((i) => ({ grams: i.grams, per100g: per100gOf(i) })));

export const totalGrams = (items: Array<{ grams: number }>) => items.reduce((s, i) => s + i.grams, 0);

export function toEditItem(it: ResultItem, i: number): EditItem {
  return {
    key: `ai-${i}`,
    aiIndex: i,
    name: it.name,
    name_cs: it.name_cs,
    cooking_method: it.cooking_method,
    confidence: it.confidence,
    grams: it.grams,
    gramsAi: it.grams,
    isAddedFat: !!it.isAddedFat,
    source: it.food ? "db" : it.per100g_ai ? "ai" : "none",
    foodId: it.food?.id ?? null,
    foodLabel: it.food?.name_cs ?? null,
    per100g: per100gOf(it),
    per100gAi: it.per100g_ai,
  };
}
