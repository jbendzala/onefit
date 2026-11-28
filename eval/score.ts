import type { MealAnalysis } from "../shared/schema.ts";
import { matchItems } from "../shared/match.ts";
import { computeTotals, findFood, type FoodEntry, type Nutrients } from "../shared/nutrition.ts";
import type { Meal } from "./dataset.ts";

export interface ScoredItem { name: string; name_cs: string; grams: number; fallback?: Partial<Nutrients> | null }

export interface MealScore {
  nPred: number;
  nTruth: number;
  nMatched: number;
  /** Per matched pair: |pred-truth|/truth. */
  itemApes: number[];
  matches: Array<{ pred: string; truth: string; predG: number; truthG: number; score: number }>;
  missed: string[];
  extra: string[];
  predTotalG: number;
  truthTotalG: number;
  /** Signed (pred-truth)/truth on plate total. */
  totalErr: number;
  predKcal: number;
  truthKcal: number;
  /** null when some truth item is missing from the nutrition DB (kcal not comparable). */
  kcalErr: number | null;
  unmappedTruth: string[];
  unmappedPred: string[];
  /** |AI kcal/100g - DB kcal/100g| / DB, for predicted items the DB knows. */
  aiPer100Apes: number[];
}

/** Model items plus the added-fat guess as its own line (truth lists oil as an item when weighed). */
export function predictedItems(a: MealAnalysis): ScoredItem[] {
  const items: ScoredItem[] = a.items.map((i) => ({ name: i.name, name_cs: i.name_cs, grams: i.grams, fallback: i.per100g_estimate ?? null }));
  const f = a.added_fat_guess;
  if (f && f.grams > 0) items.push({ name: f.type, name_cs: f.type, grams: f.grams });
  return items;
}

export function scoreMeal(a: MealAnalysis, meal: Meal, db: readonly FoodEntry[]): MealScore {
  const pred = predictedItems(a);
  const truth = meal.truth.items;
  const m = matchItems(pred, truth);
  const usedP = new Set(m.map((x) => x.pred)), usedT = new Set(m.map((x) => x.truth));
  const matches = m.map((x) => ({
    pred: pred[x.pred]!.name, truth: truth[x.truth]!.name,
    predG: pred[x.pred]!.grams, truthG: truth[x.truth]!.grams, score: Math.round(x.score * 100) / 100,
  }));
  const predTotalG = pred.reduce((s, i) => s + i.grams, 0);
  const truthTotalG = meal.plateTotal;
  const pk = computeTotals(pred, db), tk = computeTotals(truth, db);
  const aiPer100Apes = a.items.flatMap((i) => {
    const hit = findFood(i, db);
    return hit && i.per100g_estimate && hit.food.per100g.kcal > 0
      ? [Math.abs(i.per100g_estimate.kcal - hit.food.per100g.kcal) / hit.food.per100g.kcal] : [];
  });
  return {
    nPred: pred.length, nTruth: truth.length, nMatched: m.length,
    itemApes: matches.filter((x) => x.truthG > 0).map((x) => Math.abs(x.predG - x.truthG) / x.truthG),
    matches,
    missed: truth.filter((_, j) => !usedT.has(j)).map((t) => t.name),
    extra: pred.filter((_, i) => !usedP.has(i)).map((p) => p.name),
    predTotalG, truthTotalG,
    totalErr: (predTotalG - truthTotalG) / truthTotalG,
    predKcal: pk.totals.kcal, truthKcal: tk.totals.kcal,
    kcalErr: tk.unmapped.length || tk.totals.kcal <= 0 ? null : (pk.totals.kcal - tk.totals.kcal) / tk.totals.kcal,
    unmappedTruth: tk.unmapped, unmappedPred: pk.unmapped, aiPer100Apes,
  };
}
