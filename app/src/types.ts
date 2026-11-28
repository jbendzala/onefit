// Mirrors shared/analyze.ts (AnalyzeMealResult) and the server's /models response.

export type NutrientKey = "kcal" | "protein_g" | "carbs_g" | "fat_g" | "fiber_g" | "sugar_g" | "salt_g";
export type Nutrients = Record<NutrientKey, number>;

export interface ModelInfo {
  id: string;
  label: string;
  provider: string;
  model: string;
  tier: "small" | "large";
  available: boolean;
  missingKey: string | null;
}

export interface ResultItem {
  name: string;
  name_cs: string;
  grams: number;
  cooking_method: string;
  confidence: number;
  food: { id: string; name: string; name_cs: string; per100g: Nutrients } | null;
  /** Model's per-100 g estimate; used when food (DB match) is null. */
  per100g_ai: Nutrients | null;
  isAddedFat?: boolean;
}

export interface FoodOption {
  id: string;
  name: string;
  name_cs: string;
  per100g: Nutrients;
}

/** Where an ingredient's nutrient values come from. */
export type NutrientSource = "db" | "ai" | "user" | "none";

/** An ingredient as edited on the detail screen. */
export interface EditItem {
  key: string;
  /** Index in result.items; null = added by the user. */
  aiIndex: number | null;
  name: string;
  name_cs: string;
  cooking_method: string;
  confidence: number | null;
  grams: number;
  gramsAi: number | null;
  isAddedFat: boolean;
  source: NutrientSource;
  foodId: string | null;
  foodLabel: string | null;
  per100g: Nutrients | null;
  per100gAi: Nutrients | null;
}

export interface AnalyzeResult {
  ok: boolean;
  modelId: string;
  modelVersion?: string;
  promptVersion: string;
  latencyMs: number;
  usage?: { inputTokens: number; outputTokens: number };
  costUsd: number | null;
  repaired?: boolean;
  rescaledToG?: number;
  items: ResultItem[];
  fatSuggestion: { type: string; grams: number } | null;
  notes?: string | null;
  rawAnalysis?: unknown;
  error?: string;
}

export type RunState =
  | { status: "running" }
  | { status: "done"; result: AnalyzeResult }
  | { status: "error"; error: string };

export interface Photo {
  uri: string;
  base64: string;
  width: number;
  height: number;
}
