/**
 * Fuzzy food-name matching across Czech and English names.
 * Used by the eval (prediction <-> truth) and by the nutrition lookup (name -> DB entry).
 */

/** Words that describe preparation/serving, not the food itself. */
const STOP = new Set([
  "a", "an", "the", "and", "with", "of", "in", "on", "s", "se", "na", "v", "ve", "z", "ze", "k", "ke",
  "boiled", "steamed", "fried", "deep", "pan", "sauteed", "roasted", "roast", "baked", "grilled",
  "braised", "simmered", "stewed", "raw", "fresh", "cooked", "sliced", "chopped", "plain", "homemade",
  "varene", "vareny", "varena", "dusene", "duseny", "dusena", "smazene", "smazeny", "smazena",
  "pecene", "peceny", "pecena", "grilovane", "grilovany", "grilovana", "syrove", "syrovy", "syrova",
  "cerstve", "cerstvy", "cerstva", "restovane", "restovany", "restovana", "plátky", "platky",
]);

/** Normalised token or prefix -> canonical token. Prefix keys need length >= 4. */
const SYN: Record<string, string> = {
  brambor: "potato", potato: "potato", hranolk: "fries", fries: "fries", chips: "fries",
  knedlik: "dumpling", dumpling: "dumpling", housk: "bread", bread: "bread", chleb: "bread",
  rohlik: "roll", roll: "roll", ryze: "rice", rice: "rice", testovin: "pasta", pasta: "pasta",
  spaghetti: "pasta", spaget: "pasta", noodle: "pasta",
  kure: "chicken", chicken: "chicken", krut: "turkey", turkey: "turkey",
  vepr: "pork", pork: "pork", hovez: "beef", beef: "beef", svickov: "sirloin", sirloin: "sirloin",
  rizek: "schnitzel", schnitzel: "schnitzel", cutlet: "schnitzel", escalope: "schnitzel",
  mashed: "mash", mash: "mash", puree: "mash", kase: "mash", gulas: "goulash", goulash: "goulash",
  losos: "salmon", salmon: "salmon", ryba: "fish", fish: "fish",
  omack: "sauce", sauce: "sauce", gravy: "sauce", smetan: "cream", cream: "cream",
  zeli: "cabbage", cabbage: "cabbage", sauerkraut: "cabbage", kysane: "cabbage",
  okur: "cucumber", cucumber: "cucumber", rajc: "tomato", tomato: "tomato", salat: "salad", salad: "salad",
  lettuce: "lettuce", mrkev: "carrot", mrkv: "carrot", carrot: "carrot", cibul: "onion", onion: "onion",
  brokolic: "broccoli", broccoli: "broccoli", cock: "lentil", lentil: "lentil",
  brusink: "cranberry", cranberry: "cranberry", jablk: "apple", apple: "apple", banan: "banana", banana: "banana",
  vejce: "egg", egg: "egg", sunk: "ham", ham: "ham", syr: "cheese", cheese: "cheese", eidam: "edam", edam: "edam",
  tvaroh: "quark", quark: "quark", jogurt: "yogurt", yogurt: "yogurt", yoghurt: "yogurt",
  maslo: "butter", butter: "butter", olej: "oil", oil: "oil", sadlo: "lard", lard: "lard",
  ovesn: "oat", oat: "oat", oatmeal: "oat",
  polevk: "soup", soup: "soup", bramborack: "potato", tatar: "tartar", tartar: "tartar",
  smazak: "cheese", slunecnic: "sunflower", sunflower: "sunflower",
};
const PREFIX_KEYS = Object.keys(SYN).filter((k) => k.length >= 4).sort((a, b) => b.length - a.length);

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stem(t: string): string {
  if (t.length > 4 && t.endsWith("ies")) return t.slice(0, -3) + "y";
  if (t.length > 4 && t.endsWith("es") && !t.endsWith("ses")) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  if (t.length > 4 && /[yeaiuo]$/.test(t)) return t.slice(0, -1);
  return t;
}

function canon(t: string): string {
  const direct = SYN[t] ?? SYN[stem(t)];
  if (direct) return direct;
  const p = PREFIX_KEYS.find((k) => t.startsWith(k));
  return p ? SYN[p]! : stem(t);
}

export function tokens(s: string, keepStop = false): string[] {
  const out = normalize(s).split(" ").filter(Boolean).filter((t) => keepStop || !STOP.has(t)).map(canon);
  return [...new Set(out)];
}

function trigrams(s: string): Set<string> {
  const p = `  ${s} `;
  const g = new Set<string>();
  for (let i = 0; i < p.length - 2; i++) g.add(p.slice(i, i + 3));
  return g;
}

function dice<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return (2 * n) / (a.size + b.size);
}

/** 0..1 similarity of two single names. Core food words dominate; prep words break ties. */
export function nameSimilarity(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  const core = Math.max(dice(new Set(ta), new Set(tb)), dice(trigrams(ta.join(" ")), trigrams(tb.join(" "))));
  const full = dice(new Set(tokens(a, true)), new Set(tokens(b, true)));
  return 0.85 * core + 0.15 * full;
}

export interface Named { name: string; name_cs?: string | undefined; aliases?: string[] | undefined }

/** Best similarity over all name variants (EN, CS, aliases) of two foods. */
export function foodSimilarity(a: Named, b: Named): number {
  const va = [a.name, a.name_cs, ...(a.aliases ?? [])].filter((x): x is string => !!x);
  const vb = [b.name, b.name_cs, ...(b.aliases ?? [])].filter((x): x is string => !!x);
  let best = 0;
  for (const x of va) for (const y of vb) best = Math.max(best, nameSimilarity(x, y));
  return best;
}

export interface Match { pred: number; truth: number; score: number }

/** Greedy one-to-one assignment by descending similarity. */
export function matchItems(pred: Named[], truth: Named[], threshold = 0.5): Match[] {
  const pairs: Match[] = [];
  pred.forEach((p, i) => truth.forEach((t, j) => {
    const score = foodSimilarity(p, t);
    if (score >= threshold) pairs.push({ pred: i, truth: j, score });
  }));
  pairs.sort((a, b) => b.score - a.score);
  const usedP = new Set<number>(), usedT = new Set<number>(), out: Match[] = [];
  for (const m of pairs) {
    if (usedP.has(m.pred) || usedT.has(m.truth)) continue;
    usedP.add(m.pred); usedT.add(m.truth); out.push(m);
  }
  return out;
}
