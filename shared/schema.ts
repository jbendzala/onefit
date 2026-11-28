import { z } from "zod";

/** Cooking methods the model may use. Drives hidden-fat suggestions (see fat.ts). */
export const COOKING_METHODS = [
  "raw", "boiled", "steamed", "simmered", "stewed", "braised", "fried",
  "deep_fried", "sauteed", "roasted", "baked", "grilled", "mashed", "unknown",
] as const;
export type CookingMethod = (typeof COOKING_METHODS)[number];

/** Model's guess of typical values per 100 g. Used only when the food DB has no match. */
export const Per100gEstimateSchema = z.object({
  kcal: z.number().nonnegative().max(950),
  protein_g: z.number().nonnegative().max(100),
  carbs_g: z.number().nonnegative().max(100),
  fat_g: z.number().nonnegative().max(100),
  fiber_g: z.number().nonnegative().max(100),
});
export type Per100gEstimate = z.infer<typeof Per100gEstimateSchema>;

export const MealItemSchema = z.object({
  name: z.string().min(1),
  name_cs: z.string().min(1),
  grams: z.number().nonnegative().max(5000),
  cooking_method: z.enum(COOKING_METHODS),
  confidence: z.number().min(0).max(1),
  per100g_estimate: Per100gEstimateSchema.nullable().optional(),
});
export type MealItem = z.infer<typeof MealItemSchema>;

export const AddedFatSchema = z.object({
  type: z.string().min(1),
  grams: z.number().nonnegative().max(300),
  confidence: z.number().min(0).max(1),
});
export type AddedFat = z.infer<typeof AddedFatSchema>;

/**
 * What the model returns. Grams are the model's job; nutrients come from the food DB,
 * with the model's per-100 g estimate only as a labelled fallback (design decision 1).
 */
export const MealAnalysisSchema = z.object({
  items: z.array(MealItemSchema).max(40),
  added_fat_guess: AddedFatSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
});
export type MealAnalysis = z.infer<typeof MealAnalysisSchema>;

/**
 * The same shape as plain JSON Schema, for provider-side structured output
 * (Anthropic tool input_schema, OpenAI strict json_schema, Gemini responseJsonSchema).
 * Written to satisfy OpenAI strict mode: every key required, no extra props,
 * nullables via anyOf.
 */
export const MEAL_ANALYSIS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items", "added_fat_guess", "notes"],
  properties: {
    items: {
      type: "array",
      description: "One entry per distinct visible food component.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "name_cs", "grams", "cooking_method", "confidence", "per100g_estimate"],
        properties: {
          name: { type: "string", description: "English name, generic (e.g. 'boiled potatoes')." },
          name_cs: { type: "string", description: "Czech name (e.g. 'vařené brambory')." },
          grams: { type: "number", description: "Estimated weight as served, in grams." },
          cooking_method: { type: "string", enum: [...COOKING_METHODS] },
          confidence: { type: "number", description: "0..1 confidence in the identification." },
          per100g_estimate: {
            type: "object",
            additionalProperties: false,
            description: "Typical nutrition per 100 g of this food as prepared (not for the portion).",
            required: ["kcal", "protein_g", "carbs_g", "fat_g", "fiber_g"],
            properties: {
              kcal: { type: "number" },
              protein_g: { type: "number" },
              carbs_g: { type: "number" },
              fat_g: { type: "number" },
              fiber_g: { type: "number" },
            },
          },
        },
      },
    },
    added_fat_guess: {
      anyOf: [
        {
          type: "object",
          additionalProperties: false,
          required: ["type", "grams", "confidence"],
          properties: {
            type: { type: "string", description: "e.g. 'sunflower oil', 'butter', 'lard'" },
            grams: { type: "number" },
            confidence: { type: "number" },
          },
        },
        { type: "null" },
      ],
    },
    notes: { anyOf: [{ type: "string" }, { type: "null" }] },
  },
} as const;
