import Constants from "expo-constants";
import { Platform } from "react-native";
import type { AnalyzeResult, ModelInfo } from "./types";

/**
 * Where the local model-lab server runs (npm run server in the repo root).
 * Default: same machine as the Expo dev server, port 8787. Override with EXPO_PUBLIC_API_URL
 * (needed with `expo start --tunnel`).
 */
export function apiBase(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, "");
  if (Platform.OS === "web" && typeof window !== "undefined") return `http://${window.location.hostname}:8787`;
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return `http://${host ?? "localhost"}:8787`;
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 120_000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiBase()}${path}`, { ...init, signal: ctrl.signal });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);
    return json as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error(`Timeout (${timeoutMs / 1000} s)`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const getModels = () => request<ModelInfo[]>("/models", {}, 5_000);

export const analyze = (body: { model: string; imageBase64: string; description?: string; plateWeightG?: number }) =>
  request<AnalyzeResult>("/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

export const searchFoods = (q: string) =>
  request<import("./types").FoodOption[]>(`/foods?q=${encodeURIComponent(q)}`, {}, 5_000);

export const saveMeal = (body: unknown) =>
  request<{ id: string; photoPath: string | null }>("/meals", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }, 30_000);
