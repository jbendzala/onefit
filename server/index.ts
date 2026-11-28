/**
 * Local model-lab server: the Expo app sends a photo, this calls the model with keys from .env.
 * Stand-in for the analyze-meal Edge Function (same shared code, same response shape).
 *   npm run server        -> http://<LAN-IP>:8787
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { z } from "zod";
import { MODELS } from "../shared/models.ts";
import { API_KEY_ENV, type AnalyzeResponse, type Provider } from "../shared/providers/index.ts";
import { analyzeMeal } from "../shared/analyze.ts";
import { SEED_FOODS } from "../shared/foods.seed.ts";
import { foodSimilarity } from "../shared/match.ts";
import { NUTRIENT_KEYS, zeroNutrients, type Nutrients } from "../shared/nutrition.ts";
import { createClient } from "@supabase/supabase-js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV_PATH = resolve(HERE, "../.env");
const PORT = Number(process.env.PORT ?? 8787);
const MAX_BODY = 15 * 1024 * 1024;

/** .env is re-read on every lookup, so adding a key needs no restart. Real env vars win. */
function envVar(name: string): string {
  if (process.env[name]?.trim()) return process.env[name]!.trim();
  try { return parseEnv(readFileSync(ENV_PATH, "utf8"))[name]?.trim() ?? ""; } catch { return ""; }
}
const keyFor = (provider: string) =>
  provider === "mock" ? "mock" : envVar(API_KEY_ENV[provider as keyof typeof API_KEY_ENV]);

const AnalyzeBody = z.object({
  model: z.string(),
  imageBase64: z.string().min(100),
  description: z.string().max(500).optional(),
  plateWeightG: z.number().positive().max(5000).optional(),
});

const Per100g = z.object(Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, z.number().nonnegative().optional()])) as Record<keyof Nutrients, z.ZodOptional<z.ZodNumber>>);
const full = (p: z.infer<typeof Per100g>): Nutrients => ({ ...zeroNutrients(), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) });

const SaveMealBody = z.object({
  modelId: z.string(),
  modelVersion: z.string().optional(),
  promptVersion: z.string(),
  latencyMs: z.number().int().optional(),
  costUsd: z.number().nullable().optional(),
  description: z.string().max(500).optional(),
  plateWeightG: z.number().positive().optional(),
  aiOutput: z.unknown(),
  photoBase64: z.string().optional(),
  items: z.array(z.object({
    name: z.string(),
    name_cs: z.string(),
    cooking_method: z.string().optional(),
    confidence: z.number().optional(),
    grams_ai: z.number().nullable(),
    grams: z.number().nonnegative(),
    removed: z.boolean(),
    is_added_fat: z.boolean().optional(),
    nutrient_source: z.enum(["db", "ai", "user"]),
    food_id: z.string().nullable().optional(),
    per100g: Per100g,
    per100g_ai: Per100g.nullable().optional(),
  })).max(60),
});

async function saveMeal(body: z.infer<typeof SaveMealBody>) {
  const url = envVar("SUPABASE_URL"), key = envVar("SUPABASE_SECRET_KEY");
  if (!url || !key) throw Object.assign(new Error("Chybí SUPABASE_URL nebo SUPABASE_SECRET_KEY v .env"), { status: 400 });
  const sb = createClient(url, key, { auth: { persistSession: false } });

  // Totals are computed here from what the user kept, not trusted from the client.
  const totals = zeroNutrients();
  for (const it of body.items.filter((i) => !i.removed)) {
    const p = full(it.per100g);
    for (const k of NUTRIENT_KEYS) totals[k] += (p[k] * it.grams) / 100;
  }
  for (const k of NUTRIENT_KEYS) totals[k] = Math.round(totals[k] * 10) / 10;

  const id = crypto.randomUUID();
  let photoPath: string | null = null;
  if (body.photoBase64) {
    photoPath = `lab/${id}.jpg`; // '<user_id>/...' once the app has auth
    const { error } = await sb.storage.from("meal-photos").upload(photoPath, Buffer.from(body.photoBase64, "base64"), { contentType: "image/jpeg" });
    if (error) throw new Error(`photo upload: ${error.message}`);
  }
  const { error: mealErr } = await sb.from("meals").insert({
    id, photo_path: photoPath, description: body.description ?? null, plate_weight_g: body.plateWeightG ?? null,
    model_id: body.modelId, model_version: body.modelVersion ?? null, prompt_version: body.promptVersion,
    latency_ms: body.latencyMs ?? null, cost_usd: body.costUsd ?? null, ai_output: body.aiOutput ?? {}, totals,
  });
  if (mealErr) throw new Error(`meals insert: ${mealErr.message}`);
  const { error: itemErr } = await sb.from("meal_items").insert(body.items.map((it, position) => ({
    meal_id: id, position, name: it.name, name_cs: it.name_cs, cooking_method: it.cooking_method ?? null,
    confidence: it.confidence ?? null, grams_ai: it.grams_ai, grams: it.grams, removed: it.removed,
    is_added_fat: it.is_added_fat ?? false, nutrient_source: it.nutrient_source, food_id: it.food_id ?? null,
    per100g: full(it.per100g), per100g_ai: it.per100g_ai ? full(it.per100g_ai) : null,
  })));
  if (itemErr) {
    await sb.from("meals").delete().eq("id", id); // keep it all-or-nothing
    throw new Error(`meal_items insert: ${itemErr.message}`);
  }
  return { id, photoPath, totals };
}

/** Fixed fake answer so the app can be tried without any key. */
const mockProvider: Provider = async () => {
  await new Promise((r) => setTimeout(r, 600));
  const output = {
    items: [
      { name: "bread dumplings", name_cs: "houskové knedlíky", grams: 180, cooking_method: "steamed", confidence: 0.9 },
      { name: "beef sirloin", name_cs: "hovězí svíčková", grams: 120, cooking_method: "braised", confidence: 0.8 },
      { name: "cream sauce", name_cs: "svíčková omáčka", grams: 200, cooking_method: "simmered", confidence: 0.85 },
      { name: "cranberries", name_cs: "brusinky", grams: 25, cooking_method: "raw", confidence: 0.7 },
      { name: "whipped cream", name_cs: "šlehačka", grams: 20, cooking_method: "raw", confidence: 0.6,
        per100g_estimate: { kcal: 257, protein_g: 3.2, carbs_g: 12.5, fat_g: 22, fiber_g: 0 } },
    ],
    added_fat_guess: null,
    notes: "Mock response: the photo was not analysed.",
  };
  return { output, rawText: JSON.stringify(output), usage: { inputTokens: 0, outputTokens: 0 }, modelVersion: "mock" } satisfies AnalyzeResponse;
};

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
  });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error("body too large");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 204, null);
    if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });
    if (req.method === "GET" && req.url === "/models") {
      return send(res, 200, MODELS.map((m) => ({
        id: m.id, label: m.label, provider: m.provider, model: m.model, tier: m.tier,
        available: !!keyFor(m.provider),
        missingKey: m.provider === "mock" || keyFor(m.provider) ? null : API_KEY_ENV[m.provider],
      })));
    }
    if (req.method === "GET" && req.url?.startsWith("/foods")) {
      const q = new URL(req.url, "http://x").searchParams.get("q")?.trim() ?? "";
      const list = q
        ? SEED_FOODS.map((f) => ({ f, s: foodSimilarity({ name: q }, f) })).filter((x) => x.s >= 0.3).sort((a, b) => b.s - a.s).slice(0, 12).map((x) => x.f)
        : [...SEED_FOODS].sort((a, b) => a.name_cs.localeCompare(b.name_cs, "cs"));
      return send(res, 200, list.map(({ id, name, name_cs, per100g }) => ({ id, name, name_cs, per100g })));
    }
    if (req.method === "POST" && req.url === "/meals") {
      const body = SaveMealBody.safeParse(JSON.parse(await readBody(req)));
      if (!body.success) return send(res, 400, { error: `${body.error.issues[0]?.path.join(".")}: ${body.error.issues[0]?.message}` });
      try {
        const saved = await saveMeal(body.data);
        console.log(`${new Date().toLocaleTimeString()} saved meal ${saved.id}  ${Math.round(saved.totals.kcal)} kcal  ${body.data.items.filter((i) => !i.removed).length} items`);
        return send(res, 200, saved);
      } catch (e) {
        return send(res, (e as { status?: number }).status ?? 500, { error: (e as Error).message });
      }
    }
    if (req.method === "POST" && req.url === "/analyze") {
      const body = AnalyzeBody.safeParse(JSON.parse(await readBody(req)));
      if (!body.success) return send(res, 400, { error: body.error.issues[0]?.message });
      const model = MODELS.find((m) => m.id === body.data.model);
      if (!model) return send(res, 404, { error: `unknown model ${body.data.model}` });
      const apiKey = keyFor(model.provider);
      if (!apiKey) return send(res, 400, { error: `missing ${API_KEY_ENV[model.provider as keyof typeof API_KEY_ENV]} in .env` });

      // Same preprocessing as the eval: long edge 1024, JPEG q85, EXIF rotation.
      const jpeg = await sharp(Buffer.from(body.data.imageBase64, "base64"))
        .rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();

      const result = await analyzeMeal({
        model, apiKey, db: SEED_FOODS,
        image: { mediaType: "image/jpeg", base64: jpeg.toString("base64") },
        ...(body.data.description ? { description: body.data.description } : {}),
        ...(body.data.plateWeightG ? { plateWeightG: body.data.plateWeightG } : {}),
      }, model.provider === "mock" ? mockProvider : undefined);

      const kcal = result.items.reduce((s, i) => s + (((i.food?.per100g ?? i.per100g_ai)?.kcal ?? 0) * i.grams) / 100, 0);
      console.log(`${new Date().toLocaleTimeString()} ${model.id.padEnd(18)} ${result.ok ? "ok " : "ERR"} ${String(result.latencyMs).padStart(6)} ms  ${result.items.length} items  ${Math.round(kcal)} kcal${result.error ? `  ${result.error.slice(0, 120)}` : ""}`);
      return send(res, 200, result);
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: (e as Error).message });
  }
}).listen(PORT, "0.0.0.0", () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i!.address);
  console.log(`model-lab server on :${PORT}`);
  for (const ip of ips) console.log(`  http://${ip}:${PORT}`);
  const missing = MODELS.filter((m) => m.provider !== "mock" && !keyFor(m.provider)).map((m) => m.id);
  if (missing.length) console.log(`no key yet for: ${missing.join(", ")} (add to .env; no restart needed)`);
});
