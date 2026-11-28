import { COOKING_METHODS, MealAnalysisSchema, type MealAnalysis } from "./schema.ts";

export type ParseResult =
  | { ok: true; data: MealAnalysis; repaired: boolean }
  | { ok: false; error: string };

/** Pull a JSON object out of a model reply (handles ```json fences and stray prose). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("no JSON object found");
  return JSON.parse(body.slice(start, end + 1));
}

const num = (v: unknown): unknown => {
  if (typeof v === "string") {
    const n = Number(v.replace(",", ".").replace(/[^\d.\-]/g, ""));
    return Number.isFinite(n) ? n : v;
  }
  return v;
};
const conf = (v: unknown): unknown => {
  const n = num(v);
  if (typeof n !== "number") return 0.5;
  return n > 1 && n <= 100 ? n / 100 : Math.min(Math.max(n, 0), 1);
};
const method = (v: unknown): string => {
  const s = String(v ?? "").toLowerCase().replace(/[\s-]+/g, "_").replace("é", "e");
  return (COOKING_METHODS as readonly string[]).includes(s) ? s : "unknown";
};

/** Best-effort coercion of near-miss outputs. Anything still invalid is a failure. */
function repair(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as Record<string, unknown>;
  const items = Array.isArray(r.items) ? r.items : Array.isArray(r.ingredients) ? r.ingredients : [];
  return {
    items: items
      .filter((it): it is Record<string, unknown> => !!it && typeof it === "object")
      .map((it) => ({
        name: String(it.name ?? it.name_en ?? it.name_cs ?? ""),
        name_cs: String(it.name_cs ?? it.name ?? ""),
        grams: num(it.grams ?? it.weight_g ?? it.weight),
        cooking_method: method(it.cooking_method),
        confidence: conf(it.confidence),
        per100g_estimate: (() => {
          const e = it.per100g_estimate as Record<string, unknown> | null | undefined;
          if (!e || typeof e !== "object") return null;
          const n = (v: unknown) => { const x = num(v); return typeof x === "number" && x >= 0 ? x : 0; };
          return { kcal: n(e.kcal), protein_g: n(e.protein_g), carbs_g: n(e.carbs_g), fat_g: n(e.fat_g), fiber_g: n(e.fiber_g) };
        })(),
      })),
    added_fat_guess:
      r.added_fat_guess && typeof r.added_fat_guess === "object"
        ? (() => {
            const f = r.added_fat_guess as Record<string, unknown>;
            return { type: String(f.type ?? "oil"), grams: num(f.grams), confidence: conf(f.confidence) };
          })()
        : null,
    notes: typeof r.notes === "string" ? r.notes : null,
  };
}

/** Validate model output (object or raw text). Counts a repair separately from a clean pass. */
export function parseModelOutput(output: unknown): ParseResult {
  let raw = output;
  if (typeof raw === "string") {
    try {
      raw = extractJson(raw);
    } catch (e) {
      return { ok: false, error: `invalid JSON: ${(e as Error).message}` };
    }
  }
  const clean = MealAnalysisSchema.safeParse(raw);
  if (clean.success) return { ok: true, data: clean.data, repaired: false };
  const fixed = MealAnalysisSchema.safeParse(repair(raw));
  if (fixed.success) return { ok: true, data: fixed.data, repaired: true };
  return { ok: false, error: `schema: ${clean.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };
}
