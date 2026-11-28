/**
 * One meal photo -> one model -> validated, rescaled, DB-mapped result.
 * Runtime-neutral: used by the local model-lab server now, the analyze-meal Edge Function later.
 */
import { MEAL_ANALYSIS_JSON_SCHEMA, type MealAnalysis } from "./schema.ts";
import { SYSTEM_PROMPT, PROMPT_VERSION, buildUserText } from "./prompt.ts";
import { parseModelOutput } from "./parse.ts";
import { rescaleToTotal } from "./rescale.ts";
import { suggestCookingFat } from "./fat.ts";
import { findFood, fromPartial, type FoodEntry, type Nutrients } from "./nutrition.ts";
import type { Per100gEstimate } from "./schema.ts";
import { PROVIDERS, ProviderError, type AnalyzeResponse, type ImageInput } from "./providers/index.ts";
import type { ModelConfig } from "./models.ts";

export interface AnalyzeMealInput {
  model: ModelConfig;
  apiKey: string;
  image: ImageInput;
  description?: string;
  plateWeightG?: number;
  db: readonly FoodEntry[];
  temperature?: number;
  timeoutMs?: number;
}

export interface ResultItem {
  name: string;
  name_cs: string;
  grams: number;
  cooking_method: string;
  confidence: number;
  /** Matched DB entry; null = not in DB (use per100g_ai, or the user enters values). */
  food: { id: string; name: string; name_cs: string; per100g: Nutrients } | null;
  /** Model's per-100 g estimate (fallback when food is null). */
  per100g_ai: Nutrients | null;
  isAddedFat?: boolean;
}

export interface AnalyzeMealResult {
  ok: boolean;
  modelId: string;
  modelVersion?: string;
  promptVersion: string;
  latencyMs: number;
  usage?: AnalyzeResponse["usage"];
  costUsd: number | null;
  repaired?: boolean;
  rescaledToG?: number;
  items: ResultItem[];
  fatSuggestion: { type: string; grams: number } | null;
  notes?: string | null;
  /** Model output before rescaling, kept for training/eval data (design: store AI output separately). */
  rawAnalysis?: MealAnalysis;
  error?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function analyzeMeal(input: AnalyzeMealInput, call = PROVIDERS[input.model.provider as keyof typeof PROVIDERS]): Promise<AnalyzeMealResult> {
  const { model } = input;
  const base = { modelId: model.id, promptVersion: PROMPT_VERSION, items: [] as ResultItem[], fatSuggestion: null, costUsd: null };
  const t0 = Date.now();
  let res: AnalyzeResponse | undefined;
  let lastErr = "";
  for (let attempt = 1; attempt <= 2 && !res; attempt++) {
    try {
      res = await call({
        model: model.model,
        system: SYSTEM_PROMPT,
        userText: buildUserText({ description: input.description }),
        images: [input.image],
        jsonSchema: MEAL_ANALYSIS_JSON_SCHEMA as unknown as Record<string, unknown>,
        temperature: model.supportsTemperature === false ? null : input.temperature ?? 0,
        maxOutputTokens: 8000,
        ...(model.effort ? { effort: model.effort } : {}),
        timeoutMs: input.timeoutMs ?? 90_000,
        ...(model.extra ? { extra: model.extra } : {}),
      }, input.apiKey);
    } catch (e) {
      lastErr = (e as Error).message;
      if (!(e instanceof ProviderError && e.retryable)) break;
      if (attempt < 2) await sleep(1500);
    }
  }
  const latencyMs = Date.now() - t0;
  if (!res) return { ...base, ok: false, latencyMs, error: lastErr };

  const costUsd = model.usdPerMTokIn === null || model.usdPerMTokOut === null
    ? null
    : (res.usage.inputTokens * model.usdPerMTokIn + res.usage.outputTokens * model.usdPerMTokOut) / 1e6;
  const meta = { ...base, latencyMs, usage: res.usage, costUsd, ...(res.modelVersion ? { modelVersion: res.modelVersion } : {}) };

  const parsed = parseModelOutput(res.output);
  if (!parsed.ok) return { ...meta, ok: false, error: parsed.error };

  const plate = input.plateWeightG && input.plateWeightG > 0 ? input.plateWeightG : undefined;
  const a = plate ? rescaleToTotal(parsed.data, plate) : parsed.data;
  type ItemIn = { name: string; name_cs: string; grams: number; cooking_method: string; confidence: number; per100g_estimate?: Per100gEstimate | null };
  const toItem = ({ per100g_estimate, ...it }: ItemIn, isAddedFat = false): ResultItem => {
    const hit = findFood(it, input.db);
    return {
      ...it,
      food: hit ? { id: hit.food.id, name: hit.food.name, name_cs: hit.food.name_cs, per100g: hit.food.per100g } : null,
      per100g_ai: per100g_estimate ? fromPartial(per100g_estimate) : null,
      ...(isAddedFat ? { isAddedFat } : {}),
    };
  };
  const items = a.items.map((i) => toItem(i));
  const f = a.added_fat_guess;
  if (f && f.grams > 0) items.push(toItem({ name: f.type, name_cs: f.type, grams: f.grams, cooking_method: "unknown", confidence: f.confidence }, true));

  return {
    ...meta,
    ok: true,
    repaired: parsed.repaired,
    ...(plate ? { rescaledToG: plate } : {}),
    items,
    fatSuggestion: suggestCookingFat(a),
    notes: a.notes ?? null,
    rawAnalysis: parsed.data,
  };
}
