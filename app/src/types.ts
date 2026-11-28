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
  isAddedFat?: boolean;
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
