/**
 * Model comparison harness.
 *   npm run eval -- --models gemini-flash,claude-haiku-5.5 --modes a,b,c --limit 5
 * Modes: a = photo only, b = photo + description, c = mode-a output rescaled to plate weight (no extra call).
 * Raw responses are cached per --run-id, so re-running the same id only re-scores (and retries failures).
 */
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { MEAL_ANALYSIS_JSON_SCHEMA } from "../shared/schema.ts";
import { PROMPT_VERSION, SYSTEM_PROMPT, buildUserText } from "../shared/prompt.ts";
import { parseModelOutput } from "../shared/parse.ts";
import { rescaleToTotal } from "../shared/rescale.ts";
import { SEED_FOODS } from "../shared/foods.seed.ts";
import { PROVIDERS, API_KEY_ENV, ProviderError, type AnalyzeResponse } from "../shared/providers/index.ts";
import { MODELS, type ModelConfig } from "../shared/models.ts";
import { loadDataset, type Meal } from "./dataset.ts";
import { loadImage } from "./images.ts";
import { scoreMeal, type MealScore } from "./score.ts";
import { mockAnalyze } from "./mock.ts";
import { mean, quantile, pct, fixed, toCsv } from "./stats.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(resolve(HERE, "../.env")); } catch { /* no .env: rely on real env */ }

const { values: args } = parseArgs({
  options: {
    models: { type: "string" },
    modes: { type: "string", default: "a,b,c" },
    view: { type: "string", default: "top" },
    dataset: { type: "string", default: join(HERE, "dataset") },
    "run-id": { type: "string" },
    limit: { type: "string" },
    concurrency: { type: "string", default: "4" },
    temperature: { type: "string", default: "0" },
    "timeout-ms": { type: "string", default: "90000" },
    "max-tokens": { type: "string", default: "8000" },
    fresh: { type: "boolean", default: false },
  },
});

type CallMode = "photo" | "photo_desc";
type ReportMode = "a_photo" | "b_photo_desc" | "c_plate_weight";
const MODE_SOURCE: Record<ReportMode, CallMode> = { a_photo: "photo", b_photo_desc: "photo_desc", c_plate_weight: "photo" };
const MODE_KEY: Record<string, ReportMode> = { a: "a_photo", b: "b_photo_desc", c: "c_plate_weight" };

interface RawRecord {
  model: string; mode: CallMode; meal: string;
  ok: boolean; error?: string; attempts: number;
  latencyMs?: number; response?: AnalyzeResponse;
}

const exists = (p: string) => access(p).then(() => true, () => false);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "");

async function main() {
  const runId = args["run-id"] ?? stamp();
  const outDir = join(HERE, "results", runId);
  const modes = args.modes!.split(",").map((m) => MODE_KEY[m.trim()]).filter((m): m is ReportMode => !!m);
  if (!modes.length) throw new Error("--modes must contain a, b and/or c");
  const view = args.view as "top" | "angle" | "both";
  const temperature = Number(args.temperature);

  // models
  const wanted = args.models?.split(",").map((s) => s.trim());
  let models: ModelConfig[] = wanted
    ? wanted.map((id) => MODELS.find((m) => m.id === id) ?? (() => { throw new Error(`unknown model ${id}; see shared/models.ts`); })())
    : MODELS.filter((m) => m.provider !== "mock");
  const missingKey = models.filter((m) => m.provider !== "mock" && !process.env[API_KEY_ENV[m.provider]]);
  if (missingKey.length) console.warn(`skipping (no API key): ${missingKey.map((m) => `${m.id} [${API_KEY_ENV[m.provider as keyof typeof API_KEY_ENV]}]`).join(", ")}`);
  models = models.filter((m) => !missingKey.includes(m));
  if (!models.length) throw new Error("no runnable models. Add keys to .env, or try --models mock");

  // dataset
  const { meals: all, problems } = await loadDataset(resolve(args.dataset!));
  problems.forEach((p) => console.warn(`dataset: ${p}`));
  const meals = args.limit ? all.slice(0, Number(args.limit)) : all;
  if (!meals.length) throw new Error(`no meals in ${args.dataset}. See eval/README.md`);

  const callModes = [...new Set(modes.map((m) => MODE_SOURCE[m]))];
  const jobs = models.flatMap((model) => callModes.flatMap((mode) =>
    meals.filter((meal) => mode === "photo" || meal.truth.description).map((meal) => ({ model, mode, meal }))));

  console.log(`run ${runId}: ${models.length} models × ${callModes.join("/")} × ${meals.length} meals = ${jobs.length} calls (prompt ${PROMPT_VERSION}, view ${view})`);

  const raw = new Map<string, RawRecord>();
  const key = (m: string, mode: string, meal: string) => `${m}|${mode}|${meal}`;
  let done = 0;

  async function runJob(job: { model: ModelConfig; mode: CallMode; meal: Meal }) {
    const file = join(outDir, "raw", job.model.id, job.mode, `${job.meal.id}.json`);
    if (!args.fresh && (await exists(file))) {
      const cached = JSON.parse(await readFile(file, "utf8")) as RawRecord;
      if (cached.ok) { raw.set(key(job.model.id, job.mode, job.meal.id), cached); done++; return; }
    }
    const rec = await callModel(job.model, job.mode, job.meal, view, temperature);
    raw.set(key(job.model.id, job.mode, job.meal.id), rec);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(rec, null, 2));
    done++;
    process.stdout.write(`\r  ${done}/${jobs.length} calls${rec.ok ? "" : `  (last error: ${job.model.id} ${job.meal.id}: ${rec.error?.slice(0, 80)})`}   `);
  }

  const queue = [...jobs];
  await Promise.all(Array.from({ length: Number(args.concurrency) }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) await runJob(j);
  }));
  process.stdout.write("\n");

  // score
  const perMeal: Array<Record<string, unknown>> = [];
  const details: unknown[] = [];
  const summary: Array<Record<string, unknown>> = [];

  for (const model of models) for (const mode of modes) {
    const src = MODE_SOURCE[mode];
    const scores: MealScore[] = [], latencies: number[] = [], costs: number[] = [];
    let n = 0, failures = 0, repaired = 0;
    const versions = new Set<string>();
    for (const meal of meals) {
      const rec = raw.get(key(model.id, src, meal.id));
      if (!rec) continue; // e.g. mode b without description
      n++;
      if (rec.latencyMs !== undefined) latencies.push(rec.latencyMs);
      if (rec.response?.modelVersion) versions.add(rec.response.modelVersion);
      const cost = costUsd(model, rec.response);
      if (cost !== null) costs.push(cost);
      const parsed = rec.ok && rec.response ? parseModelOutput(rec.response.output) : { ok: false as const, error: rec.error ?? "no response" };
      if (!parsed.ok) {
        failures++;
        perMeal.push({ model: model.id, mode, meal: meal.id, ok: false, error: parsed.error });
        continue;
      }
      if (parsed.repaired) repaired++;
      const analysis = mode === "c_plate_weight" ? rescaleToTotal(parsed.data, meal.plateTotal) : parsed.data;
      const s = scoreMeal(analysis, meal, SEED_FOODS);
      scores.push(s);
      details.push({ model: model.id, mode, meal: meal.id, ...s });
      perMeal.push({
        model: model.id, mode, meal: meal.id, ok: true, repaired: parsed.repaired,
        n_truth: s.nTruth, n_pred: s.nPred, n_matched: s.nMatched,
        item_mape: fixed(mean(s.itemApes), 3), total_err: fixed(s.totalErr, 3),
        pred_g: Math.round(s.predTotalG), truth_g: Math.round(s.truthTotalG),
        pred_kcal: Math.round(s.predKcal), truth_kcal: Math.round(s.truthKcal), kcal_err: s.kcalErr === null ? "" : fixed(s.kcalErr, 3),
        latency_ms: rec.latencyMs ?? "", missed: s.missed.join("; "), extra: s.extra.join("; "),
      });
    }
    const tp = scores.reduce((a, s) => a + s.nMatched, 0);
    const predN = scores.reduce((a, s) => a + s.nPred, 0);
    const truthN = scores.reduce((a, s) => a + s.nTruth, 0);
    const precision = predN ? tp / predN : NaN, recall = truthN ? tp / truthN : NaN;
    const itemApes = scores.flatMap((s) => s.itemApes);
    const totals = scores.map((s) => s.totalErr);
    const kcals = scores.map((s) => s.kcalErr).filter((x): x is number => x !== null);
    summary.push({
      model: model.id, tier: model.tier, mode, model_version: [...versions].join(" "),
      n_meals: n, failure_rate: fixed(n ? failures / n : NaN, 3), repaired_rate: fixed(n ? repaired / n : NaN, 3),
      precision: fixed(precision, 3), recall: fixed(recall, 3), f1: fixed((2 * precision * recall) / (precision + recall), 3),
      item_grams_mape: fixed(mean(itemApes), 3), item_grams_median_ape: fixed(quantile(itemApes, 0.5), 3),
      total_grams_mape: fixed(mean(totals.map(Math.abs)), 3), total_grams_bias: fixed(mean(totals), 3),
      kcal_mape: fixed(mean(kcals.map(Math.abs)), 3), kcal_bias: fixed(mean(kcals), 3), kcal_n: kcals.length,
      ai_kcal100_mape: fixed(mean(scores.flatMap((s) => s.aiPer100Apes)), 3),
      latency_p50_ms: Math.round(quantile(latencies, 0.5)) || "", latency_p95_ms: Math.round(quantile(latencies, 0.95)) || "",
      usd_per_photo: costs.length === n && n ? fixed(mean(costs), 5) : "",
    });
  }

  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "summary.csv"), toCsv(summary));
  await writeFile(join(outDir, "per-meal.csv"), toCsv(perMeal));
  await writeFile(join(outDir, "details.jsonl"), details.map((d) => JSON.stringify(d)).join("\n") + "\n");
  await writeFile(join(outDir, "summary.md"), markdown(runId, summary, meals.length, view));
  await writeFile(join(outDir, "run.json"), JSON.stringify({
    runId, promptVersion: PROMPT_VERSION, modes, view, temperature, dataset: args.dataset, meals: meals.map((m) => m.id),
    models: models.map((m) => ({ id: m.id, model: m.model })), foodDb: SEED_FOODS[0]?.source, finishedAt: new Date().toISOString(),
  }, null, 2));

  console.log("\n" + markdown(runId, summary, meals.length, view));
  console.log(`written to ${outDir}`);
  const unmapped = new Set(details.flatMap((d: any) => d.unmappedTruth as string[]));
  if (unmapped.size) console.warn(`truth items missing from food DB (kcal skipped for those meals): ${[...unmapped].join(", ")}`);
}

async function callModel(model: ModelConfig, mode: CallMode, meal: Meal, view: string, temperature: number): Promise<RawRecord> {
  const base = { model: model.id, mode, meal: meal.id };
  if (model.provider === "mock") return { ...base, ok: true, attempts: 1, latencyMs: 0, response: mockAnalyze(meal, mode) };

  const paths = view === "both" ? [meal.photos.top, meal.photos.angle] : [view === "angle" ? meal.photos.angle ?? meal.photos.top : meal.photos.top ?? meal.photos.angle];
  const images = await Promise.all(paths.filter((p): p is string => !!p).map((p) => loadImage(p)));
  const req = {
    model: model.model, system: SYSTEM_PROMPT,
    userText: buildUserText(mode === "photo_desc" ? { description: meal.truth.description } : {}),
    images, jsonSchema: MEAL_ANALYSIS_JSON_SCHEMA as unknown as Record<string, unknown>,
    temperature: model.supportsTemperature === false ? null : temperature,
    maxOutputTokens: Number(args["max-tokens"]), timeoutMs: Number(args["timeout-ms"]),
    ...(model.extra ? { extra: model.extra } : {}),
    ...(model.effort ? { effort: model.effort } : {}),
  };
  const apiKey = process.env[API_KEY_ENV[model.provider]]!;
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const t0 = performance.now();
    try {
      const response = await PROVIDERS[model.provider](req, apiKey);
      return { ...base, ok: true, attempts: attempt, latencyMs: Math.round(performance.now() - t0), response };
    } catch (e) {
      lastErr = (e as Error).message;
      if (!(e instanceof ProviderError && e.retryable) || attempt === 3) return { ...base, ok: false, error: lastErr, attempts: attempt };
      await sleep(2000 * 2 ** (attempt - 1));
    }
  }
  return { ...base, ok: false, error: lastErr, attempts: 3 };
}

function costUsd(m: ModelConfig, r?: AnalyzeResponse): number | null {
  if (!r || m.usdPerMTokIn === null || m.usdPerMTokOut === null) return null;
  return (r.usage.inputTokens * m.usdPerMTokIn + r.usage.outputTokens * m.usdPerMTokOut) / 1e6;
}

function markdown(runId: string, rows: Array<Record<string, unknown>>, nMeals: number, view: string): string {
  const head = ["model", "mode", "fail", "prec", "recall", "item g MAPE", "total g MAPE", "total g bias", "kcal MAPE", "AI kcal/100g err", "p50 ms", "p95 ms", "$/photo"];
  const p = (v: unknown) => pct(v === "" ? NaN : Number(v));
  const lines = rows.map((r) => [
    r.model, r.mode, p(r.failure_rate), p(r.precision), p(r.recall), p(r.item_grams_mape), p(r.total_grams_mape),
    p(r.total_grams_bias), `${p(r.kcal_mape)} (n=${r.kcal_n})`, p(r.ai_kcal100_mape), r.latency_p50_ms, r.latency_p95_ms, r.usd_per_photo || "–",
  ].join(" | "));
  return [
    `# Eval ${runId}`, "",
    `Meals: ${nMeals} · view: ${view} · prompt ${PROMPT_VERSION} · food DB: provisional seed (kcal is relative, not absolute)`, "",
    `| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...lines.map((l) => `| ${l} |`), "",
    "AI kcal/100g err = model's own per-100 g kcal vs our table, where the table knows the food (how trustworthy the fallback is). bias > 0 = overestimates. Mode c rescales mode-a output to the weighed plate total, so its total-g error is ~0 by construction; look at item-g MAPE.",
  ].join("\n") + "\n";
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
