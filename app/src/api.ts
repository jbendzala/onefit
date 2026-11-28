import Constants from "expo-constants";
import { Platform } from "react-native";
import type { AnalyzeResult, FoodOption, ModelInfo } from "./types";
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "./supabase";

/**
 * Backend:
 * - default: Supabase Edge Function `api` (what TestFlight builds use)
 * - EXPO_PUBLIC_API_URL set (e.g. http://localhost:8787 in app/.env.local): the local
 *   model-lab server from `npm run server`, for quick backend changes without deploying.
 */
const LOCAL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");

export function apiBase(): string {
  if (LOCAL === "auto") {
    if (Platform.OS === "web" && typeof window !== "undefined") return `http://${window.location.hostname}:8787`;
    return `http://${Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost"}:8787`;
  }
  return LOCAL || `${SUPABASE_URL}/functions/v1/api`;
}

export const backendLabel = () => (LOCAL ? `lokální server ${apiBase()}` : "Supabase");

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 120_000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
    if (!LOCAL) {
      headers.authorization = `Bearer ${await accessToken()}`;
      headers.apikey = SUPABASE_KEY;
    }
    const res = await fetch(`${apiBase()}${path}`, { ...init, headers, signal: ctrl.signal });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error ?? json?.message ?? `HTTP ${res.status}`);
    return json as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error(`Timeout (${timeoutMs / 1000} s)`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const getModels = () => request<ModelInfo[]>("/models", {}, 15_000);

export const analyze = (body: { model: string; imageBase64: string; description?: string; plateWeightG?: number }) =>
  request<AnalyzeResult>("/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

export const searchFoods = (q: string) => request<FoodOption[]>(`/foods?q=${encodeURIComponent(q)}`, {}, 10_000);

export const saveMeal = (body: unknown) =>
  request<{ id: string; photoPath: string | null }>("/meals", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }, 30_000);
