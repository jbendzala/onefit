import { anthropic } from "./anthropic.ts";
import { gemini } from "./gemini.ts";
import { openai } from "./openai.ts";
import type { Provider } from "./types.ts";

export const PROVIDERS = { anthropic, gemini, openai } satisfies Record<string, Provider>;
export type ProviderName = keyof typeof PROVIDERS;
export const API_KEY_ENV: Record<ProviderName, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
};
export * from "./types.ts";
