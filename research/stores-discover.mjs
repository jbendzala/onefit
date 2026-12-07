// Find relevant apps in Google Play + App Store (CZ and SK storefronts) via store search.
// Output: data/apps.json  [{store, appId, title, developer, score, categories[], queries[]}]
import gplay from "google-play-scraper";
import { writeFileSync } from "node:fs";

const QUERIES = {
  tracking: ["kalorické tabulky", "počítání kalorií", "kalorie", "hubnutí", "makroživiny", "přerušovaný půst", "calorie counter"],
  exercise: ["cvičení doma", "posilovna", "fitness trénink", "běhání", "workout", "jóga", "cvičení"],
  mealplan: ["jídelníček", "jídelníček na hubnutí", "meal plan", "krabičková dieta", "dieta"],
  recipes: ["recepty", "zdravé recepty", "fitness recepty", "vaření", "recipes"],
};
const SK_QUERIES = { tracking: ["kalorické tabuľky", "chudnutie"], exercise: ["cvičenie doma"], mealplan: ["jedálniček"], recipes: ["recepty"] };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const apps = new Map();
const add = (store, appId, info, category, q) => {
  const key = `${store}:${appId}`;
  const a = apps.get(key) ?? { store, appId, ...info, categories: [], queries: [] };
  if (!a.categories.includes(category)) a.categories.push(category);
  if (!a.queries.includes(q)) a.queries.push(q);
  apps.set(key, a);
};

async function searchBoth(country, lang, queries) {
  for (const [category, qs] of Object.entries(queries)) {
    for (const q of qs) {
      try {
        const res = await gplay.search({ term: q, num: 30, country, lang });
        for (const r of res) add("google_play", r.appId, { title: r.title, developer: r.developer, score: r.score }, category, q);
      } catch (e) { console.warn("play", q, e.message); }
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=${country}&entity=software&limit=25`;
        const json = await (await fetch(url)).json();
        for (const r of json.results ?? []) {
          add("app_store", String(r.trackId), { title: r.trackName, developer: r.artistName, score: r.averageUserRating, ratingCount: r.userRatingCount }, category, q);
        }
      } catch (e) { console.warn("appstore", q, e.message); }
      process.stdout.write(`\r${apps.size} apps…`);
      await sleep(1500);
    }
  }
}

await searchBoth("cz", "cs", QUERIES);
await searchBoth("sk", "sk", SK_QUERIES);
const list = [...apps.values()].sort((a, b) => b.queries.length - a.queries.length);
writeFileSync(new URL("./data/apps.json", import.meta.url), JSON.stringify(list, null, 2));
console.log(`\nsaved ${list.length} apps (${list.filter((a) => a.store === "google_play").length} Play, ${list.filter((a) => a.store === "app_store").length} App Store)`);
