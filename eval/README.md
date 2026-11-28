# Eval harness

Compares vision models on Czech meal photos: what's on the plate (identification) and how much (grams), scored separately.

## Run

```bash
cp .env.example .env            # add the keys you have; models without a key are skipped
npm run eval:mock -- --dataset <dir>   # offline pipeline check, no API calls
npm run eval -- --limit 3 --models gemini-flash,claude-haiku-5.5   # cheap smoke test
npm run eval                    # all models with keys, modes a,b,c, top photo
```

Flags: `--models` (ids from `shared/models.ts`), `--modes a,b,c`, `--view top|angle|both`, `--limit N`,
`--run-id X` (resume/re-score: cached raw responses are reused, failures retried), `--fresh`,
`--concurrency 4`, `--temperature 0`.

Modes: **a** photo only · **b** photo + `description` from truth.json (meals without one are skipped) ·
**c** mode-a output rescaled to the weighed plate total (no extra API call).

Output in `results/<run-id>/`: `summary.md`, `summary.csv` (one row per model × mode), `per-meal.csv`,
`details.jsonl` (every match, missed and extra item: read this to check the fuzzy matcher), `run.json`.

**Before a paid run:** verify model IDs in `shared/models.ts` and fill in prices (left null on purpose).

## Capturing a meal

1. Copy `dataset/_example/` to `dataset/<meal-id>/` (e.g. `004-rizek-salat`). Folders starting with `_` are ignored.
2. Weigh the empty plate, then each component as you add it (kitchen scale, grams). Weigh cooking oil/butter
   that ends up on the plate if you can, and list it as an item.
3. Photograph: `top.jpg` (straight down, whole plate visible) and `angle.jpg` (~45°). Normal light, phone camera,
   no flash. Leave cutlery in shot. It's a free scale reference, like in real use.
4. Fill `truth.json`: `meal`, `plate_total_g` (food only, without plate), `items[]` with `name`, `name_cs`, `grams`,
   `cooking_method`; optionally a `description` written the way a user would type it ("guláš, 5 knedlíků").
5. Aim for variety: home cooking and canteen/restaurant, mixed dishes (guláš, svíčková), separable plates
   (řízek + brambory), breakfasts (rohlík, tvaroh), soups, salads. Target 50–80 meals.

Photos are gitignored. Share them via LFS or a drive.

## Notes on the numbers

- kcal uses the **provisional** food table in `shared/foods.seed.ts` for both truth and prediction, so kcal error
  is comparable across models but not an absolute claim. Meals whose truth items are missing from the table are
  excluded from kcal (warning printed). Add entries as needed.
- Mode c's total-grams error is ~0 by construction. Its item-grams MAPE shows whether the model's *split* is right.
  When a model misses components, rescaling inflates the rest, which shows up here.
- Matching is fuzzy (CZ/EN, diacritics, synonyms in `shared/match.ts`, threshold 0.5). Skim `details.jsonl` after
  the first real run and add synonyms where a correct item was counted as missed.
