import type { CookingMethod, MealAnalysis } from "./schema.ts";

const FAT_METHODS: ReadonlySet<CookingMethod> = new Set(["fried", "deep_fried", "sauteed", "roasted"]);
const FAT_WORDS = /\b(oil|butter|lard|olej|máslo|maslo|sádlo|sadlo|ghee)\b/i;

/** Design decision 6: suggest a cooking-fat line when the method implies hidden fat. */
export function suggestCookingFat(a: MealAnalysis): { type: string; grams: number } | null {
  if (a.added_fat_guess && a.added_fat_guess.grams > 0) return null;
  if (a.items.some((i) => FAT_WORDS.test(i.name) || FAT_WORDS.test(i.name_cs))) return null;
  const fatty = a.items.filter((i) => FAT_METHODS.has(i.cooking_method));
  if (!fatty.length) return null;
  // ~5 g per fried component, 10 g for deep-fried (absorbed oil); a starting point the user adjusts.
  const grams = fatty.reduce((s, i) => s + (i.cooking_method === "deep_fried" ? 10 : 5), 0);
  return { type: "sunflower oil", grams };
}
