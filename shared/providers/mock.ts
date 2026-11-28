import type { AnalyzeResponse, Provider } from "./types.ts";

/** Fixed fake answer (svíčková + one food not in the table) so the app works without any key. */
export const mockProvider: Provider = async () => {
  await new Promise((r) => setTimeout(r, 600));
  const output = {
    items: [
      { name: "bread dumplings", name_cs: "houskové knedlíky", grams: 180, cooking_method: "steamed", confidence: 0.9 },
      { name: "beef sirloin", name_cs: "hovězí svíčková", grams: 120, cooking_method: "braised", confidence: 0.8 },
      { name: "cream sauce", name_cs: "svíčková omáčka", grams: 200, cooking_method: "simmered", confidence: 0.85 },
      { name: "cranberries", name_cs: "brusinky", grams: 25, cooking_method: "raw", confidence: 0.7 },
      { name: "whipped cream", name_cs: "šlehačka", grams: 20, cooking_method: "raw", confidence: 0.6,
        per100g_estimate: { kcal: 257, protein_g: 3.2, carbs_g: 12.5, fat_g: 22, fiber_g: 0 } },
    ],
    added_fat_guess: null,
    notes: "Mock response: the photo was not analysed.",
  };
  return { output, rawText: JSON.stringify(output), usage: { inputTokens: 0, outputTokens: 0 }, modelVersion: "mock" } satisfies AnalyzeResponse;
};
