// Download reviews for apps in data/apps.json.
//   Google Play: Czech (cs, cz) and Slovak (sk, sk) reviews, newest first, up to MAX_PER per app+lang.
//   App Store:   public RSS feed, CZ and SK storefronts, up to 500 per app+country (Apple's limit).
// Output: data/app_reviews.jsonl (one review per line). Resumable via data/app_reviews.done.
// Author names are NOT stored (not needed for analysis; GDPR data minimisation).
import gplay from "google-play-scraper";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const OUT = new URL("./data/app_reviews.jsonl", import.meta.url);
const DONE = new URL("./data/app_reviews.done", import.meta.url);
const MAX_PER = Number(process.env.MAX_PER ?? 3000);
const apps = JSON.parse(readFileSync(new URL("./data/apps.json", import.meta.url), "utf8"));
const done = new Set(existsSync(DONE) ? readFileSync(DONE, "utf8").split("\n").filter(Boolean) : []);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let total = 0;

const write = (rows) => {
  if (!rows.length) return;
  appendFileSync(OUT, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  total += rows.length;
};
const meta = (app, extra) => ({
  app_id: app.appId, app_title: app.title, developer: app.developer, app_categories: app.categories, ...extra,
});

async function playReviews(app, lang, country) {
  let token, n = 0;
  do {
    let res;
    for (let attempt = 1; ; attempt++) {
      try {
        res = await gplay.reviews({ appId: app.appId, lang, country, sort: gplay.sort.NEWEST, num: 150, paginate: true, nextPaginationToken: token });
        break;
      } catch (e) {
        if (attempt >= 3) { console.warn(`\nplay ${app.appId} ${lang}: ${e.message}`); return n; }
        await sleep(5000 * attempt);
      }
    }
    const rows = (res.data ?? []).map((r) => ({
      source: "google_play",
      source_detail: meta(app, { store_country: country, review_lang: lang }),
      id: `gp:${r.id}`,
      date: r.date,
      rating: r.score,
      title: r.title ?? null,
      text: r.text,
      thumbs_up: r.thumbsUp,
      app_version: r.version ?? null,
      developer_reply: r.replyText ?? null,
      url: r.url ?? `https://play.google.com/store/apps/details?id=${app.appId}`,
    }));
    write(rows);
    n += rows.length;
    token = res.nextPaginationToken;
    await sleep(800);
  } while (token && n < MAX_PER);
  return n;
}

async function appStoreReviews(app, country) {
  let n = 0;
  for (let page = 1; page <= 10; page++) {
    const url = `https://itunes.apple.com/${country}/rss/customerreviews/page=${page}/id=${app.appId}/sortby=mostrecent/json`;
    let json;
    try { json = await (await fetch(url)).json(); } catch { break; }
    const entries = [].concat(json?.feed?.entry ?? []).filter((e) => e?.["im:rating"]);
    if (!entries.length) break;
    write(entries.map((e) => ({
      source: "app_store",
      source_detail: meta(app, { store_country: country }),
      id: `as:${e.id?.label}`,
      date: e.updated?.label,
      rating: Number(e["im:rating"]?.label),
      title: e.title?.label ?? null,
      text: e.content?.label ?? "",
      thumbs_up: Number(e["im:voteSum"]?.label ?? 0),
      app_version: e["im:version"]?.label ?? null,
      developer_reply: null,
      url: `https://apps.apple.com/${country}/app/id${app.appId}`,
    })));
    n += entries.length;
    if (entries.length < 50) break;
    await sleep(700);
  }
  return n;
}

let i = 0;
for (const app of apps) {
  i++;
  const jobs = app.store === "google_play" ? [["cs", "cz"], ["sk", "sk"]] : [["cz"], ["sk"]];
  for (const job of jobs) {
    const key = `${app.store}:${app.appId}:${job.join("-")}`;
    if (done.has(key)) continue;
    const n = app.store === "google_play" ? await playReviews(app, job[0], job[1]) : await appStoreReviews(app, job[0]);
    appendFileSync(DONE, key + "\n");
    process.stdout.write(`\r[${i}/${apps.length}] ${app.store} ${String(app.title).slice(0, 30).padEnd(30)} ${job.join("-")} +${n}  total ${total}      `);
  }
}
console.log(`\nfinished, ${total} reviews this run`);
