// YouTube comments for Czech/Slovak videos about recipes, meal plans, weight loss, training.
// Official YouTube Data API v3. Needs YOUTUBE_API_KEY in the repo-root .env.
// Quota: 10,000 units/day. search = 100 units, one comment page (100 comments) = 1 unit.
// Output: data/youtube_comments.jsonl. Author names are not stored.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const env = parseEnv(readFileSync(new URL("../.env", import.meta.url), "utf8"));
const KEY = env.YOUTUBE_API_KEY;
if (!KEY) throw new Error("YOUTUBE_API_KEY missing in .env");
const OUT = new URL("./data/youtube_comments.jsonl", import.meta.url);
const DONE = new URL("./data/youtube.done", import.meta.url);
const done = new Set(existsSync(DONE) ? readFileSync(DONE, "utf8").split("\n").filter(Boolean) : []);
const VIDEOS_PER_QUERY = Number(process.env.VIDEOS_PER_QUERY ?? 25);
const PAGES_PER_VIDEO = Number(process.env.PAGES_PER_VIDEO ?? 5); // up to 500 top-level comments

const QUERIES = [
  ["recipes", "cs", "zdravé recepty"], ["recipes", "cs", "fitness recepty"], ["recipes", "cs", "rychlé recepty na večeři"],
  ["recipes", "cs", "meal prep česky"], ["recipes", "sk", "zdravé recepty na chudnutie"],
  ["mealplan", "cs", "jídelníček na hubnutí"], ["mealplan", "cs", "co jím za den hubnutí"], ["mealplan", "cs", "krabičková dieta"],
  ["mealplan", "sk", "jedálniček na chudnutie"],
  ["tracking", "cs", "počítání kalorií"], ["tracking", "cs", "kalorické tabulky aplikace"], ["tracking", "cs", "jak zhubnout"],
  ["tracking", "cs", "kalorický deficit"], ["tracking", "sk", "počítanie kalórií"],
  ["exercise", "cs", "cvičení doma"], ["exercise", "cs", "trénink v posilovně"], ["exercise", "cs", "hubnutí cvičení"],
  ["exercise", "sk", "cvičenie doma"], ["exercise", "sk", "tréning posilňovňa"],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(path, params) {
  const url = `https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: KEY })}`;
  const res = await fetch(url);
  const json = await res.json();
  if (!res.ok) {
    const reason = json?.error?.errors?.[0]?.reason;
    if (reason === "quotaExceeded") { console.log("\nDaily quota used up. Re-run tomorrow; finished videos are skipped."); process.exit(0); }
    throw Object.assign(new Error(`${res.status} ${reason ?? ""} ${json?.error?.message ?? ""}`), { reason });
  }
  return json;
}

let total = 0;
for (const [category, lang, q] of QUERIES) {
  const search = await api("search", {
    part: "snippet", type: "video", q, maxResults: String(VIDEOS_PER_QUERY),
    regionCode: lang === "sk" ? "SK" : "CZ", relevanceLanguage: lang, order: "relevance",
  });
  for (const item of search.items ?? []) {
    const vid = item.id.videoId;
    if (done.has(vid)) continue;
    let token, pages = 0, n = 0;
    try {
      do {
        const page = await api("commentThreads", {
          part: "snippet,replies", videoId: vid, maxResults: "100", order: "relevance", textFormat: "plainText",
          ...(token ? { pageToken: token } : {}),
        });
        const rows = [];
        for (const t of page.items ?? []) {
          const top = t.snippet.topLevelComment.snippet;
          const base = {
            source: "youtube",
            source_detail: { video_id: vid, video_title: item.snippet.title, channel: item.snippet.channelTitle, video_published: item.snippet.publishedAt, query: q, query_lang: lang, category },
            url: `https://www.youtube.com/watch?v=${vid}`,
          };
          rows.push({ ...base, id: `yt:${t.id}`, date: top.publishedAt, text: top.textDisplay, likes: top.likeCount, is_reply: false, reply_count: t.snippet.totalReplyCount });
          for (const r of t.replies?.comments ?? []) {
            rows.push({ ...base, id: `yt:${r.id}`, date: r.snippet.publishedAt, text: r.snippet.textDisplay, likes: r.snippet.likeCount, is_reply: true });
          }
        }
        if (rows.length) appendFileSync(OUT, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
        n += rows.length;
        token = page.nextPageToken;
        pages++;
        await sleep(200);
      } while (token && pages < PAGES_PER_VIDEO);
    } catch (e) {
      if (e.reason !== "commentsDisabled") console.warn(`\n${vid}: ${e.message}`);
    }
    appendFileSync(DONE, vid + "\n");
    total += n;
    process.stdout.write(`\r${q.padEnd(32)} ${item.snippet.title.slice(0, 40).padEnd(40)} +${n}  total ${total}   `);
  }
}
console.log(`\nfinished, ${total} comments this run`);
