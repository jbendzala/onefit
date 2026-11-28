# CLAUDE.md — Calorie / Nutrition App (working title)

Context for Claude Code. Read this first in every session. Keep it up to date
when a decision changes (edit the relevant section, don't append a log).

## What we're building

A mobile app for the Czech market (Jakub + friends). Core idea:

1. **Snap a meal** → AI identifies ingredients and estimates grams per ingredient.
2. **Correct fast** → photo on screen with one gram slider per ingredient; macros
   and micronutrients recalculate live.
3. Later: **AI coach chat**, **weekly meal plans**, and **Rohlík.cz cart building**
   via Rohlík's official MCP server (user confirms + pays in Rohlík, we never order).

Positioning (from market research, Nov 2026): win on trust. Free core, no ads,
honest billing, AI that's easy to correct, real Czech food data. Charge for AI
features, the coach, meal plans and Rohlík carts.

## Current phase: proof of concept

Goal: pick the best vision model for ingredient + portion recognition, and ship a
PoC capture screen to Google Play internal testing and TestFlight.

Out of scope for now: auth flows beyond basics, payments, Rohlík integration,
chat coach, meal plans.

**Status (2026-11-28):** Step 1 harness built and verified end to end with the mock
model. **Model lab** built: Expo app (`/app`) with one button per model + a local
server (`/server`) that holds the keys, so we can compare models on real photos by
hand. All 6 models work (billing on). Detail screen: per-ingredient editing (DB
pick or manual per-100 g values), add ingredient, **save to Supabase** (project
`exertujjxmbdqfhiungo`, EU/Ireland; migration applied: `meals`, `meal_items`,
private bucket `meal-photos`). **Backend is the `api` Edge Function** (deployed;
`npm run functions:deploy`), testers sign in anonymously (RLS per user). The local
server stays for dev (`EXPO_PUBLIC_API_URL=auto` in `app/.env.local`). iOS: EAS
project `@bendzalaj/onefit`, bundle id `com.jbendzala.onefit`, TestFlight via
`eas build -p ios --profile production --auto-submit` (run interactively: Apple login). Waiting on: dataset (weighed meals + photos),
Gemini/OpenAI prices in `shared/models.ts`. `analyze-meal` Edge Function and app
auth not started.

## Commands

Node >= 22.13 (Expo SDK 58 requirement): `nvm install 22`.

```bash
npm install && (cd app && npm install)
npm run typecheck                        # shared + eval + server
(cd app && npx tsc --noEmit)             # app
npm run server                           # model-lab server on :8787, reads .env per request
npm run app                              # Expo dev server; open in Expo Go (same Wi-Fi) or press w
npm run eval:mock -- --dataset <dir>     # offline pipeline check
npm run eval -- --limit 3 --models gemini-flash,claude-haiku-5.5
npm run eval                             # full comparison; see eval/README.md
```

## Stack

- **App:** React Native + Expo (TypeScript). Camera via `expo-camera` (or
  `react-native-vision-camera` if we need more control). Builds via EAS
  (`eas build`, `eas submit`) to Play internal testing + TestFlight.
- **Backend:** Supabase — Auth, Postgres, Storage (private bucket for photos,
  RLS on), Edge Functions (Deno/TS) for all model calls.
- **Model calls only from Edge Functions.** API keys never ship in the app.
- **Eval harness:** TypeScript on Node (tsx), so the same prompt + schema code
  moves into the Edge Function unchanged.
- **Model lab (PoC only):** `/server` is a local Node stand-in for the
  `analyze-meal` Edge Function (`POST /analyze`, `GET /models`, `GET /foods?q=`,
  `POST /meals`). Same `shared/analyze.ts`, same response shape, keys from `.env`
  (incl. `SUPABASE_SECRET_KEY`, server-only). The app finds it at `<Expo dev host>:8787`; override with
  `EXPO_PUBLIC_API_URL` (needed with `expo start --tunnel`). Not for production.

## Repo layout

```
/app                  Expo app (SDK 58): model lab screen + result detail with gram sliders
/server               local model-lab server (POST /analyze, GET /models)
/supabase/functions   Edge Functions (analyze-meal, ...) (empty)
/supabase/migrations  SQL (empty)
/shared               prompt, schema, parsing, matching, nutrient math, provider clients
/eval                 model comparison harness (run.ts, score.ts, models.ts)
/eval/dataset         <meal-id>/{top,angle}.jpg + truth.json (photos gitignored)
/eval/results         <run-id>/summary.md, summary.csv, per-meal.csv, details.jsonl
```

`/shared` rules: runtime-neutral (Node + Deno). No Node APIs, `fetch` only, keys
passed as arguments, imports use explicit `.ts` extensions, external deps limited
to `zod`. The Edge Function (`supabase/functions/api`) imports a generated copy,
`supabase/functions/_shared` (`scripts/sync-shared.mjs`, run by `npm run
functions:deploy`); its `deno.json` maps `zod` and `@supabase/supabase-js` to npm.
Provider keys for the function are Supabase secrets (`supabase secrets set`).
App config: `app/.env` holds only public `EXPO_PUBLIC_*` values and is committed.

Key files: `shared/schema.ts` (zod + JSON Schema for structured output),
`shared/prompt.ts` (bump `PROMPT_VERSION` on change), `shared/parse.ts`
(validate/repair), `shared/match.ts` (CZ/EN fuzzy matching + synonyms),
`shared/nutrition.ts` + `shared/foods.seed.ts` (provisional per-100 g table),
`shared/meals.ts` (save payload, totals, food search: used by server + function),
`shared/rescale.ts`, `shared/fat.ts`, `shared/models.ts` (model list, labels,
prices), `shared/analyze.ts` (photo -> model -> validated, rescaled, DB-mapped
result; the Edge Function should call this), `shared/providers/*` (Anthropic forced
tool use, Gemini `responseJsonSchema`, OpenAI strict `json_schema`).

App notes: Expo APIs change per SDK; check versioned docs before using one
(see `app/AGENTS.md`). On web, `Alert.alert` is a no-op: use `src/notify.ts`.
The web image manipulator needs both resize dimensions (no `null` side).

## Key design decisions

1. **Nutrients come from the food database × grams; the model's own numbers are a
   labelled fallback.** The model returns ingredients + grams, plus a per-100 g
   estimate per item. The app uses the DB value when the food matches and the AI
   estimate only when it doesn't (shown as "Odhad AI"); the user can override either
   (pick a DB food or type values). Always per 100 g, so sliders recalc on device
   with no AI call. The eval measures how far AI per-100 g kcal is from the DB.
   (Changed 2026-11-28: before, unknown foods showed 0 kcal.)
2. **Sliders are per ingredient in grams**, not per macro. Macros/micros derive
   from grams. User can also add / remove / rename ingredients.
3. **Identification and portion size are evaluated separately.** Models are good
   at "what", bad at "how much".
4. **AI is an estimate, never presented as exact.** Always a one-tap manual path.
   If the analysis fails, keep the photo and let the user log manually.
5. **Optional "plate weight" input:** if the user enters the total plate weight,
   rescale the model's per-ingredient grams to that total (keep the model's split).
   Reddit test: this cut error from ~29% to ~17%. Caveat: if the model misses a
   component, rescaling inflates the others. The eval measures this (mode c).
6. Hidden fat (oil, butter) is invisible in photos — ask for / suggest a cooking
   fat line item when cooking_method implies it (fried, sautéed, roasted).
   Model returns `added_fat_guess`; `shared/fat.ts` suggests one if it didn't.
7. **Structured output on every provider**, then zod validation regardless.
   Clean vs repaired vs failed outputs are counted separately in the eval.

## Model output schema (lives in /shared/schema.ts)

```json
{
  "items": [
    {
      "name": "boiled potatoes",
      "name_cs": "vařené brambory",
      "grams": 180,
      "cooking_method": "boiled",
      "confidence": 0.85,
      "per100g_estimate": { "kcal": 86, "protein_g": 1.7, "carbs_g": 20, "fat_g": 0.1, "fiber_g": 1.8 }
    }
  ],
  "added_fat_guess": { "type": "butter", "grams": 5, "confidence": 0.4 },
  "notes": null
}
```

`cooking_method` is an enum: raw, boiled, steamed, simmered, stewed, braised,
fried, deep_fried, sauteed, roasted, baked, grilled, mashed, unknown.
`added_fat_guess` and `notes` are nullable.

## Eval plan (Step 1)

**Dataset:** 50–80 typical Czech meals, each ingredient weighed on a kitchen
scale. Photos: top-down + ~45° angle. Capture protocol in `eval/README.md`.

```
eval/dataset/<meal-id>/top.jpg
eval/dataset/<meal-id>/angle.jpg
eval/dataset/<meal-id>/truth.json
```

`truth.json` (template: `eval/dataset/_example/`; `_`-prefixed folders are ignored):
```json
{
  "meal": "svíčková s knedlíkem",
  "description": "svíčková, 4 knedlíky, brusinky",
  "plate_total_g": 520,
  "items": [
    { "name": "bread dumplings", "name_cs": "houskové knedlíky", "grams": 160, "cooking_method": "steamed" },
    { "name": "beef sirloin", "name_cs": "hovězí svíčková", "grams": 110, "cooking_method": "braised" },
    { "name": "cream sauce", "name_cs": "svíčková omáčka", "grams": 220, "cooking_method": "simmered" },
    { "name": "cranberries", "name_cs": "brusinky", "grams": 30, "cooking_method": "raw" }
  ]
}
```

Optional larger benchmark: Nutrition5k (Google; dishes with per-ingredient weights).

**Models to compare** (`shared/models.ts`; verify IDs + fill prices before a paid run):
small/fast — Gemini Flash-Lite, Gemini Flash, Claude Haiku 5.5, a GPT mini model;
larger — Claude Sonnet 5.5, Gemini Pro. Reddit data suggests bigger models are not
better at portions, so don't assume.

**Input modes:** (a) photo only, (b) photo + short text description,
(c) mode-a output rescaled to plate total weight (decision 5; no extra call).

**Metrics per model × mode:**
- ingredient precision / recall (fuzzy match: synonyms + CZ/EN names, `shared/match.ts`;
  no LLM judge yet: review `details.jsonl` and extend synonyms instead)
- grams error per matched ingredient (MAPE + median) and total plate grams error + bias
- total kcal error after mapping to the nutrition DB (provisional seed table for now)
- latency p50/p95, cost per photo, failure + repair rate (invalid JSON, timeouts)

**Output:** `eval/results/<run-id>/` with `summary.csv` + `summary.md`, one row per
model × mode. Same prompt and temperature (0) for all models; models that reject
temperature (GPT reasoning models) omit it. Images resized to 1024px long edge, JPEG q85.

## PoC capture screen (Step 2)

1. Camera → capture → resize/compress on device → upload to Supabase Storage.
2. Call Edge Function `analyze-meal` (photo path, optional description, optional
   plate weight) → returns schema above. Reuse `/shared` prompt, schema, parse,
   rescale and the chosen provider client.
3. Screen: photo at top; list of ingredients, each with name (editable),
   gram slider + numeric input, delete; "add ingredient"; totals card
   (kcal, protein, carbs, fat, fiber + key micros) recalculated live via
   `shared/nutrition.ts`.
4. Save meal → Postgres (`meals`, `meal_items`), store the original AI output and
   the user's corrected grams separately (corrections are future training/eval data).
   Done for the lab: `meals.ai_output` keeps the model output; each `meal_items` row
   has `grams_ai` vs `grams`, `removed` (AI items the user deleted), `nutrient_source`
   (db/ai/user), `per100g` used and `per100g_ai`. `user_id` is null until auth;
   RLS policies already require `user_id = auth.uid()` for app clients.

## Nutrition data

- Czech food composition database (NutriDatabáze, nutridatabaze.cz) — primary for
  generic Czech foods. **Check license before shipping.**
- Open Food Facts — packaged products / barcodes (ODbL).
- USDA FoodData Central — fallback for generic foods.
- Later: Rohlík product data for ordered products (exact values).
- Map model ingredient names → DB entries via a lookup table + fuzzy search;
  keep a curated table of common Czech dishes (svíčková, guláš, řízek,
  tvarohový šáteček…) with per-100 g values.
- **Now:** `shared/foods.seed.ts` is a provisional ~45-entry table of approximate
  values (macros, fiber, sugar, salt; no micros). Lab/eval only, not for real users.
- User-confirmed values in `meal_items` (`nutrient_source = 'user'`) are a source
  for growing our own Czech table.
- Known matcher weakness: dish names containing another food's name (e.g. "hovězí
  svíčková na smetaně" matched the sauce, not the beef). Fix with aliases as seen.

## Conventions

- TypeScript strict everywhere. zod for all external data.
- Secrets in `.env` / Supabase secrets only. Never commit keys. `.env.example`
  lists names only.
- UI strings: Czech first, English second (i18n from day one).
- Units: grams and kcal; show per-package values where we know package size.
- Don't add ads, dark patterns, or long onboarding questionnaires — these were
  top complaints about competitors.
- Photos and meal logs are personal data (GDPR); diet data may count as health
  data. Private storage, RLS, data export + delete from the start.

## Open questions

- Final app name.
- Which nutrition DB licenses allow commercial use.
- Rohlík: partnership / commercial use of their MCP server (email pending).
- Pricing: free core; premium ~99–149 Kč/month and/or a lifetime option.

## Background research (summary)

- Store reviews (41k): price/paywall is the #1 complaint (27% of 1–2★), then bad
  updates (15%), bugs (12%), ads (11%). Kalorické tabulky (CZ leader) ~2.7★.
- Reddit: AI photo models identify food well but misjudge portions by ~20–50% and
  overestimate; users accept AI as a co-pilot for eating out. Long-term trackers
  rotate known meals — supports plan → order → one-tap log.
