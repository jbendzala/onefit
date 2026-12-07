// Reddit posts + comments about calorie tracking apps, meal plans, recipes and training.
// Official Reddit API (OAuth "script" app, application-only). Needs REDDIT_CLIENT_ID and
// REDDIT_CLIENT_SECRET in the repo-root .env (create at https://www.reddit.com/prefs/apps).
// Output: data/reddit.jsonl. Usernames are not stored.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const env = parseEnv(readFileSync(new URL("../.env", import.meta.url), "utf8"));
if (!env.REDDIT_CLIENT_ID || !env.REDDIT_CLIENT_SECRET) throw new Error("REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET missing in .env");
const UA = "script:onefit-research:0.1 (market research)";
const OUT = new URL("./data/reddit.jsonl", import.meta.url);
const DONE = new URL("./data/reddit.done", import.meta.url);
const done = new Set(existsSync(DONE) ? readFileSync(DONE, "utf8").split("\n").filter(Boolean) : []);
const POSTS_PER_SEARCH = Number(process.env.POSTS_PER_SEARCH ?? 50);

const EN_Q = ["calorie app", "calorie tracking app", "MyFitnessPal", "AI food scanner", "photo calorie", "meal plan app", "macro tracking app", "barcode scanner"];
const SEARCHES = [
  ...["loseit", "CICO", "caloriecount", "MyFitnessPal", "nutrition", "Volumeeating", "intermittentfasting"].flatMap((s) => EN_Q.map((q) => ["tracking", s, q])),
  ...["MealPrepSunday", "EatCheapAndHealthy", "HealthyFood"].flatMap((s) => ["meal plan", "app", "recipes app"].map((q) => ["mealplan", s, q])),
  ...["Fitness", "xxfitness", "bodyweightfitness", "homegym"].flatMap((s) => ["workout app", "training app", "nutrition app"].map((q) => ["exercise", s, q])),
  ...["czech", "Slovakia", "Prague"].flatMap((s) => ["kalorie", "hubnutí", "posilovna", "fitness", "dieta", "gym", "calorie"].map((q) => ["local", s, q])),
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tokenRes = await fetch("https://www.reddit.com/api/v1/access_token", {
  method: "POST",
  headers: { authorization: "Basic " + btoa(`${env.REDDIT_CLIENT_ID}:${env.REDDIT_CLIENT_SECRET}`), "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
  body: "grant_type=client_credentials",
});
const { access_token } = await tokenRes.json();
if (!access_token) throw new Error(`Reddit auth failed (${tokenRes.status})`);

async function get(path) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://oauth.reddit.com${path}`, { headers: { authorization: `Bearer ${access_token}`, "user-agent": UA } });
    if (res.status === 429 && attempt < 4) { await sleep(10_000 * attempt); continue; }
    if (!res.ok) throw new Error(`${res.status} ${path}`);
    await sleep(700); // stay well under 100 requests/minute
    return res.json();
  }
}

const flatten = (children, base, depth, rows) => {
  for (const c of children ?? []) {
    if (c.kind !== "t1") continue;
    const d = c.data;
    rows.push({ ...base, id: `rd:${d.name}`, kind: "comment", depth, date: new Date(d.created_utc * 1000).toISOString(), text: d.body, score: d.score });
    if (d.replies?.data?.children) flatten(d.replies.data.children, base, depth + 1, rows);
  }
};

let total = 0;
for (const [category, sub, q] of SEARCHES) {
  let listing;
  try { listing = await get(`/r/${sub}/search?${new URLSearchParams({ q, restrict_sr: "1", sort: "relevance", t: "all", limit: String(POSTS_PER_SEARCH) })}`); }
  catch (e) { console.warn(`\n${sub} "${q}": ${e.message}`); continue; }
  for (const p of listing.data?.children ?? []) {
    const d = p.data;
    if (done.has(d.name)) continue;
    const base = { source: "reddit", source_detail: { subreddit: sub, post_id: d.name, post_title: d.title, query: q, category }, url: `https://www.reddit.com${d.permalink}` };
    const rows = [{ ...base, id: `rd:${d.name}`, kind: "post", depth: -1, date: new Date(d.created_utc * 1000).toISOString(), text: `${d.title}\n\n${d.selftext ?? ""}`.trim(), score: d.score, num_comments: d.num_comments }];
    try {
      const thread = await get(`/comments/${d.id}?limit=200&depth=4&sort=top`);
      flatten(thread?.[1]?.data?.children, base, 0, rows);
    } catch (e) { console.warn(`\n${d.id}: ${e.message}`); }
    appendFileSync(OUT, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    appendFileSync(DONE, d.name + "\n");
    total += rows.length;
    process.stdout.write(`\rr/${sub.padEnd(20)} ${q.padEnd(22)} +${rows.length}  total ${total}   `);
  }
}
console.log(`\nfinished, ${total} posts+comments this run`);
