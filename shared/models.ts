import type { ProviderName } from "./providers/index.ts";

export interface ModelConfig {
  /** Short label used in result tables and folder names. */
  id: string;
  /** Button label in the model-lab app. */
  label: string;
  provider: ProviderName | "mock";
  model: string;
  tier: "small" | "large";
  /** USD per 1M tokens. null = unknown -> cost column left blank. */
  usdPerMTokIn: number | null;
  usdPerMTokOut: number | null;
  /** false for models that reject a temperature param. */
  supportsTemperature?: boolean;
  /** Reasoning effort (Claude). Lower = faster/cheaper; thinking can't be turned off on 5.5 models. */
  effort?: "low" | "medium" | "high";
  extra?: Record<string, unknown>;
}

/**
 * VERIFY BEFORE A PAID RUN: model IDs change and prices are deliberately left null.
 * Fill prices from each provider's pricing page; the run records the resolved model version.
 * Gemini uses Google's "-latest" aliases so they resolve to the current Flash-Lite / Flash / Pro.
 */
export const MODELS: ModelConfig[] = [
  { id: "gemini-flash-lite", label: "Gemini Flash-Lite", provider: "gemini", model: "gemini-flash-lite-latest", tier: "small", usdPerMTokIn: null, usdPerMTokOut: null },
  { id: "gemini-flash", label: "Gemini Flash", provider: "gemini", model: "gemini-flash-latest", tier: "small", usdPerMTokIn: null, usdPerMTokOut: null },
  { id: "claude-haiku-5.5", label: "Claude Haiku 5.5", provider: "anthropic", model: "claude-haiku-5-5", tier: "small", usdPerMTokIn: 0.1, usdPerMTokOut: 0.5, supportsTemperature: false, effort: "low" },
  { id: "gpt-mini", label: "GPT mini", provider: "openai", model: "gpt-5-mini", tier: "small", usdPerMTokIn: null, usdPerMTokOut: null, supportsTemperature: false, extra: { reasoning_effort: "low" } },
  { id: "claude-sonnet-5.5", label: "Claude Sonnet 5.5", provider: "anthropic", model: "claude-sonnet-5-5", tier: "large", usdPerMTokIn: 2, usdPerMTokOut: 10, supportsTemperature: false, effort: "low" },
  { id: "gemini-pro", label: "Gemini Pro", provider: "gemini", model: "gemini-pro-latest", tier: "large", usdPerMTokIn: null, usdPerMTokOut: null },
  // Offline pipeline check: perturbs the truth, no API call. Never included unless asked for.
  { id: "mock", label: "Mock (bez API)", provider: "mock", model: "mock", tier: "small", usdPerMTokIn: 0, usdPerMTokOut: 0 },
];
