import type { AnalyzeResponse } from "../shared/providers/index.ts";
import type { Meal } from "./dataset.ts";

/** Deterministic PRNG so mock runs are reproducible. */
function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 2 ** 32;
}

/** Fake model: drops ~10% of items, overestimates grams ~20% with noise. Tests the pipeline only. */
export function mockAnalyze(meal: Meal, mode: string): AnalyzeResponse {
  const r = rng(meal.id + mode);
  const gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
  const items = meal.truth.items
    .filter(() => r() > 0.1)
    .map((t) => ({
      name: t.name, name_cs: t.name_cs,
      grams: Math.round(t.grams * Math.exp(Math.log(1.2) + 0.3 * gauss())),
      cooking_method: "unknown", confidence: 0.7, per100g_estimate: null,
    }));
  const output = { items, added_fat_guess: null, notes: null };
  return { output, rawText: JSON.stringify(output), usage: { inputTokens: 0, outputTokens: 0 }, modelVersion: "mock" };
}
