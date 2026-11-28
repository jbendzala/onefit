import { z } from "zod";

/** Cooking methods the model may use. Drives hidden-fat suggestions (see fat.ts). */
export const COOKING_METHODS = [
  "raw", "boiled", "steamed", "simmered", "stewed", "braised", "fried",
  "deep_fried", "sauteed", "roasted", "baked", "grilled", "mashed", "unknown",
] as const;
export type CookingMethod = (typeof COOKING_METHODS)[number];

export const MealItemSchema = z.object({
  name: z.string().min(1),
  name_cs: z.string().min(1),
  grams: z.number().nonnegative().max(5000),
  cooking_method: z.enum(COOKING_METHODS),
  confidence: z.number().min(0).max(1),
});
export type MealItem = z.infer<typeof MealItemSchema>;

export const AddedFatSchema = z.object({
  type: z.string().min(1),
  grams: z.number().nonnegative().max(300),
  confidence: z.number().min(0).max(1),
});
export type AddedFat = z.infer<typeof AddedFatSchema>;

/** What the model returns. It never returns nutrients (design decision 1). */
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
        required: ["name", "name_cs", "grams", "cooking_method", "confidence"],
        properties: {
          name: { type: "string", description: "English name, generic (e.g. 'boiled potatoes')." },
          name_cs: { type: "string", description: "Czech name (e.g. 'vařené brambory')." },
          grams: { type: "number", description: "Estimated weight as served, in grams." },
          cooking_method: { type: "string", enum: [...COOKING_METHODS] },
          confidence: { type: "number", description: "0..1 confidence in the identification." },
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
