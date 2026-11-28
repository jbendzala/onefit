import { readdir, readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const TruthSchema = z.object({
  meal: z.string(),
  /** Short user-style text for input mode (b), e.g. "svíčková, 2 knedlíky". */
  description: z.string().optional(),
  plate_total_g: z.number().positive().optional(),
  items: z.array(z.object({
    name: z.string(),
    name_cs: z.string(),
    grams: z.number().nonnegative(),
    cooking_method: z.string().optional(),
  })).min(1),
  notes: z.string().optional(),
});
export type Truth = z.infer<typeof TruthSchema>;

export interface Meal {
  id: string;
  truth: Truth;
  plateTotal: number;
  photos: { top?: string; angle?: string };
}

const exists = (p: string) => access(p).then(() => true, () => false);

async function findPhoto(dir: string, base: string): Promise<string | undefined> {
  for (const ext of ["jpg", "jpeg", "png", "webp", "heic", "JPG", "JPEG", "PNG", "HEIC"]) {
    const p = join(dir, `${base}.${ext}`);
    if (await exists(p)) return p;
  }
  return undefined;
}

export async function loadDataset(root: string): Promise<{ meals: Meal[]; problems: string[] }> {
  const meals: Meal[] = [];
  const problems: string[] = [];
  const entries = (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory() && !e.name.startsWith("_") && !e.name.startsWith("."));
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const dir = join(root, e.name);
    const truthPath = join(dir, "truth.json");
    if (!(await exists(truthPath))) { problems.push(`${e.name}: missing truth.json`); continue; }
    const parsed = TruthSchema.safeParse(JSON.parse(await readFile(truthPath, "utf8")));
    if (!parsed.success) { problems.push(`${e.name}: truth.json ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`); continue; }
    const photos = { top: await findPhoto(dir, "top"), angle: await findPhoto(dir, "angle") };
    if (!photos.top && !photos.angle) { problems.push(`${e.name}: no top/angle photo`); continue; }
    const sum = parsed.data.items.reduce((s, i) => s + i.grams, 0);
    const t = parsed.data.plate_total_g;
    if (t && Math.abs(t - sum) / t > 0.1) problems.push(`${e.name}: plate_total_g ${t} vs item sum ${sum} differ >10% (check weighing)`);
    meals.push({ id: e.name, truth: parsed.data, plateTotal: t ?? sum, photos });
  }
  return { meals, problems };
}
