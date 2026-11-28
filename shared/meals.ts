/** Save-meal payload, totals and food search: shared by the local server and the `api` Edge Function. */
import { z } from "zod";
import { NUTRIENT_KEYS, zeroNutrients, type FoodEntry, type Nutrients } from "./nutrition.ts";
import { foodSimilarity } from "./match.ts";

const Per100g = z.object(
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, z.number().nonnegative().optional()])) as Record<keyof Nutrients, z.ZodOptional<z.ZodNumber>>,
);
export const fullNutrients = (p: z.infer<typeof Per100g>): Nutrients =>
  ({ ...zeroNutrients(), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) });

export const SaveMealBody = z.object({
  modelId: z.string(),
  modelVersion: z.string().optional(),
  promptVersion: z.string(),
  latencyMs: z.number().int().optional(),
  costUsd: z.number().nullable().optional(),
  description: z.string().max(500).optional(),
  plateWeightG: z.number().positive().optional(),
  aiOutput: z.unknown(),
  photoBase64: z.string().max(6_000_000).optional(),
  items: z.array(z.object({
    name: z.string(),
    name_cs: z.string(),
    cooking_method: z.string().optional(),
    confidence: z.number().optional(),
    grams_ai: z.number().nullable(),
    grams: z.number().nonnegative(),
    removed: z.boolean(),
    is_added_fat: z.boolean().optional(),
    nutrient_source: z.enum(["db", "ai", "user"]),
    food_id: z.string().nullable().optional(),
    per100g: Per100g,
    per100g_ai: Per100g.nullable().optional(),
  })).max(60),
});
export type SaveMeal = z.infer<typeof SaveMealBody>;

export const AnalyzeBody = z.object({
  model: z.string(),
  imageBase64: z.string().min(100).max(6_000_000),
  description: z.string().max(500).optional(),
  plateWeightG: z.number().positive().max(5000).optional(),
});

/** Totals from what the user kept; computed server-side, never trusted from the client. */
export function mealTotals(body: SaveMeal): Nutrients {
  const t = zeroNutrients();
  for (const it of body.items.filter((i) => !i.removed)) {
    const p = fullNutrients(it.per100g);
    for (const k of NUTRIENT_KEYS) t[k] += (p[k] * it.grams) / 100;
  }
  for (const k of NUTRIENT_KEYS) t[k] = Math.round(t[k] * 10) / 10;
  return t;
}

/** Rows for public.meals / public.meal_items (see supabase/migrations). */
export function mealRows(id: string, body: SaveMeal, photoPath: string | null, userId: string | null) {
  return {
    meal: {
      id, user_id: userId, photo_path: photoPath, description: body.description ?? null, plate_weight_g: body.plateWeightG ?? null,
      model_id: body.modelId, model_version: body.modelVersion ?? null, prompt_version: body.promptVersion,
      latency_ms: body.latencyMs ?? null, cost_usd: body.costUsd ?? null, ai_output: body.aiOutput ?? {}, totals: mealTotals(body),
    },
    items: body.items.map((it, position) => ({
      meal_id: id, position, name: it.name, name_cs: it.name_cs, cooking_method: it.cooking_method ?? null,
      confidence: it.confidence ?? null, grams_ai: it.grams_ai, grams: it.grams, removed: it.removed,
      is_added_fat: it.is_added_fat ?? false, nutrient_source: it.nutrient_source, food_id: it.food_id ?? null,
      per100g: fullNutrients(it.per100g), per100g_ai: it.per100g_ai ? fullNutrients(it.per100g_ai) : null,
    })),
  };
}

export function searchFoods(db: readonly FoodEntry[], q: string) {
  const list = q.trim()
    ? db.map((f) => ({ f, s: foodSimilarity({ name: q }, f) })).filter((x) => x.s >= 0.3).sort((a, b) => b.s - a.s).slice(0, 12).map((x) => x.f)
    : [...db].sort((a, b) => a.name_cs.localeCompare(b.name_cs, "cs"));
  return list.map(({ id, name, name_cs, per100g }) => ({ id, name, name_cs, per100g }));
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
