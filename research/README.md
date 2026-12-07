# Market research data

Raw user-generated text for analysis (complaints, wishes, language people use).
Data lands in `data/*.jsonl` (gitignored). One JSON object per line; every row has
`source` + `source_detail` saying where it came from. Author names/usernames are
deliberately **not** stored (GDPR data minimisation; not needed for analysis).

| Source | Script | Needs | Status |
|---|---|---|---|
| Google Play reviews (CZ `cs`, SK `sk`) | `stores-discover.mjs` → `stores-reviews.mjs` | nothing | running/done → `data/app_reviews.jsonl` |
| App Store reviews (CZ, SK storefronts, max 500/app/country) | same | nothing | same file |
| YouTube comments (CZ/SK videos) | `youtube.mjs` | `YOUTUBE_API_KEY` in `.env` | ready |
| Reddit posts + comments | `reddit.mjs` | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | ready |
| Instagram / TikTok / public FB groups / Google Maps reviews | Apify (to do) | `APIFY_TOKEN` + budget | not started |
| Heureka | — | — | blocked by Cloudflare bot check; not circumvented |

Run (Node 22, from this folder, after `npm install`):

```bash
node stores-discover.mjs          # -> data/apps.json (784 apps found 2026-12-07)
node stores-reviews.mjs           # resumable; MAX_PER=3000 per app+language by default
node youtube.mjs                  # resumable; stops cleanly when daily quota is used
node reddit.mjs                   # resumable
```

`apps.json` contains search noise (games etc.); filter by `source_detail.app_title`
or `app_categories` when analysing.
