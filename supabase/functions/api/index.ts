/**
 * App backend (production counterpart of /server):
 *   GET  /api/models        models + whether their key is configured
 *   GET  /api/foods?q=      food table search
 *   POST /api/analyze       photo -> model -> validated result (shared/analyze.ts)
 *   POST /api/meals         save meal + items + photo for the signed-in user
 * Every call needs a signed-in user (anonymous sign-in is fine). DB writes use the
 * user's own token, so RLS applies. Provider keys are Supabase secrets.
 */
import { createClient } from "@supabase/supabase-js";
import { MODELS } from "../_shared/models.ts";
import { API_KEY_ENV } from "../_shared/providers/index.ts";
import { mockProvider } from "../_shared/providers/mock.ts";
import { analyzeMeal } from "../_shared/analyze.ts";
import { SEED_FOODS } from "../_shared/foods.seed.ts";
import { AnalyzeBody, SaveMealBody, base64ToBytes, mealRows, searchFoods } from "../_shared/meals.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

const keyFor = (provider: string) =>
  provider === "mock" ? "mock" : Deno.env.get(API_KEY_ENV[provider as keyof typeof API_KEY_ENV]) ?? "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const path = new URL(req.url).pathname.replace(/^.*?\/api(?=\/|$)/, "") || "/";

  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: { user } } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!user) return json(401, { error: "Nepřihlášený uživatel" });

  try {
    if (req.method === "GET" && path === "/models") {
      return json(200, MODELS.map((m) => ({
        id: m.id, label: m.label, provider: m.provider, model: m.model, tier: m.tier,
        available: !!keyFor(m.provider),
        missingKey: m.provider === "mock" || keyFor(m.provider) ? null : API_KEY_ENV[m.provider],
      })));
    }
    if (req.method === "GET" && path === "/foods") {
      return json(200, searchFoods(SEED_FOODS, new URL(req.url).searchParams.get("q") ?? ""));
    }
    if (req.method === "POST" && path === "/analyze") {
      const body = AnalyzeBody.safeParse(await req.json());
      if (!body.success) return json(400, { error: body.error.issues[0]?.message });
      const model = MODELS.find((m) => m.id === body.data.model);
      if (!model) return json(404, { error: `unknown model ${body.data.model}` });
      const apiKey = keyFor(model.provider);
      if (!apiKey) return json(400, { error: `Chybí ${API_KEY_ENV[model.provider as keyof typeof API_KEY_ENV]} v Supabase secrets` });
      // The app already sends a ~1024 px JPEG (no image library in this runtime).
      const result = await analyzeMeal({
        model, apiKey, db: SEED_FOODS,
        image: { mediaType: "image/jpeg", base64: body.data.imageBase64 },
        ...(body.data.description ? { description: body.data.description } : {}),
        ...(body.data.plateWeightG ? { plateWeightG: body.data.plateWeightG } : {}),
      }, model.provider === "mock" ? mockProvider : undefined);
      console.log(JSON.stringify({ ev: "analyze", user: user.id, model: model.id, ok: result.ok, ms: result.latencyMs, items: result.items.length, err: result.error?.slice(0, 200) }));
      return json(200, result);
    }
    if (req.method === "POST" && path === "/meals") {
      const body = SaveMealBody.safeParse(await req.json());
      if (!body.success) return json(400, { error: `${body.error.issues[0]?.path.join(".")}: ${body.error.issues[0]?.message}` });
      const id = crypto.randomUUID();
      let photoPath: string | null = null;
      if (body.data.photoBase64) {
        photoPath = `${user.id}/${id}.jpg`; // RLS: first folder must be the user's id
        const { error } = await sb.storage.from("meal-photos").upload(photoPath, base64ToBytes(body.data.photoBase64), { contentType: "image/jpeg" });
        if (error) return json(500, { error: `photo upload: ${error.message}` });
      }
      const rows = mealRows(id, body.data, photoPath, user.id);
      const { error: mealErr } = await sb.from("meals").insert(rows.meal);
      if (mealErr) return json(500, { error: `meals insert: ${mealErr.message}` });
      const { error: itemErr } = await sb.from("meal_items").insert(rows.items);
      if (itemErr) {
        await sb.from("meals").delete().eq("id", id);
        return json(500, { error: `meal_items insert: ${itemErr.message}` });
      }
      return json(200, { id, photoPath, totals: rows.meal.totals });
    }
    return json(404, { error: "not found" });
  } catch (e) {
    console.error(e);
    return json(500, { error: (e as Error).message });
  }
});
