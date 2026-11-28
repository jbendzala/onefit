import type { MealAnalysis } from "./schema.ts";

/**
 * Design decision 5: the user weighed the whole plate, so keep the model's split
 * but scale every component (incl. the added-fat guess) to that total.
 */
export function rescaleToTotal(a: MealAnalysis, plateTotalG: number): MealAnalysis {
  const fat = a.added_fat_guess?.grams ?? 0;
  const sum = a.items.reduce((s, i) => s + i.grams, 0) + fat;
  if (!(plateTotalG > 0) || !(sum > 0)) return a;
  const k = plateTotalG / sum;
  return {
    ...a,
    items: a.items.map((i) => ({ ...i, grams: Math.round(i.grams * k) })),
    added_fat_guess: a.added_fat_guess
      ? { ...a.added_fat_guess, grams: Math.round(a.added_fat_guess.grams * k * 10) / 10 }
      : a.added_fat_guess,
  };
}
