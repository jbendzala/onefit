import type { FoodEntry, Nutrients } from "./nutrition.ts";

/**
 * PROVISIONAL generic values per 100 g (approximate, USDA-style / typical Czech recipes).
 * Good enough for relative kcal comparisons in the eval (truth and prediction go through
 * the same table). Replace with NutriDatabáze / USDA imports before showing numbers to users.
 * Micronutrients will come with the real DB import.
 */
const SRC = "provisional-generic-v0";
const n = (kcal: number, protein_g: number, carbs_g: number, fat_g: number, fiber_g = 0, sugar_g = 0, salt_g = 0): Nutrients =>
  ({ kcal, protein_g, carbs_g, fat_g, fiber_g, sugar_g, salt_g });

const rows: Array<[id: string, name: string, name_cs: string, per100g: Nutrients, aliases?: string[]]> = [
  ["potato_boiled", "boiled potatoes", "vařené brambory", n(86, 1.7, 20, 0.1, 1.8, 0.9, 0), ["potatoes", "brambory"]],
  ["potato_mashed", "mashed potatoes", "bramborová kaše", n(106, 1.9, 15.9, 4.2, 1.5, 1.4, 0.8), ["potato puree"]],
  ["potato_salad", "potato salad", "bramborový salát", n(150, 2, 13, 10, 1.5, 2, 0.9)],
  ["fries", "french fries", "hranolky", n(312, 3.4, 41, 15, 3.8, 0.3, 0.5)],
  ["rice_cooked", "cooked white rice", "vařená rýže", n(130, 2.7, 28.2, 0.3, 0.4, 0.1, 0), ["rice", "rýže"]],
  ["pasta_cooked", "cooked pasta", "vařené těstoviny", n(158, 5.8, 30.9, 0.9, 1.8, 0.6, 0), ["pasta", "spaghetti"]],
  ["dumpling_bread", "bread dumplings", "houskové knedlíky", n(220, 6.5, 44, 1.5, 1.8, 2, 0.9)],
  ["dumpling_potato", "potato dumplings", "bramborové knedlíky", n(170, 3.5, 36, 0.7, 2, 1, 0.8)],
  ["bread_rye", "rye-wheat bread", "chléb", n(240, 8, 47, 1.5, 5, 2.5, 1.3), ["bread"]],
  ["roll", "bread roll", "rohlík", n(290, 9, 56, 3.5, 3, 3, 1.5)],
  ["oat_porridge", "oatmeal porridge (water)", "ovesná kaše", n(71, 2.5, 12, 1.5, 1.7, 0.3, 0), ["porridge", "oatmeal"]],
  ["schnitzel_pork", "breaded pork schnitzel", "vepřový řízek", n(280, 20, 12, 17, 0.6, 0.8, 0.9), ["schnitzel", "řízek"]],
  ["schnitzel_chicken", "breaded chicken schnitzel", "kuřecí řízek", n(250, 21, 12, 13, 0.6, 0.8, 0.9)],
  ["chicken_breast", "chicken breast", "kuřecí prsa", n(165, 31, 0, 3.6, 0, 0, 0.2)],
  ["chicken_thigh", "roast chicken thigh", "kuřecí stehno", n(230, 24, 0, 15, 0, 0, 0.2)],
  ["beef_sirloin", "beef sirloin", "hovězí svíčková", n(190, 28, 0, 8.5, 0, 0, 0.2), ["braised beef"]],
  ["pork_roast", "roast pork", "vepřová pečeně", n(240, 26, 0, 15, 0, 0, 0.6)],
  ["goulash", "beef goulash", "hovězí guláš", n(140, 12, 5, 8, 0.8, 2, 1.0), ["goulash", "guláš"]],
  ["salmon", "baked salmon", "pečený losos", n(206, 22, 0, 12, 0, 0, 0.15)],
  ["sauce_svickova", "cream sauce (svíčková)", "svíčková omáčka", n(120, 2, 10, 8, 1.5, 5, 0.9), ["cream sauce", "vegetable cream sauce"]],
  ["sauce_tartar", "tartar sauce", "tatarská omáčka", n(450, 1, 5, 47, 0, 4, 1.4), ["tatarka"]],
  ["sauerkraut", "braised sauerkraut", "dušené kysané zelí", n(60, 1.2, 9, 2, 3, 5, 1.2), ["sauerkraut", "zelí"]],
  ["cranberry_sauce", "cranberry sauce", "brusinky", n(150, 0.2, 38, 0.1, 1, 33, 0), ["cranberries"]],
  ["cucumber_salad", "cucumber salad", "okurkový salát", n(20, 0.6, 4, 0.1, 0.5, 2.5, 0.3)],
  ["tomato", "tomato", "rajče", n(18, 0.9, 3.9, 0.2, 1.2, 2.6, 0)],
  ["cucumber", "cucumber", "okurka", n(15, 0.7, 3.6, 0.1, 0.5, 1.7, 0)],
  ["lettuce", "lettuce", "hlávkový salát", n(15, 1.4, 2.9, 0.2, 1.3, 0.8, 0)],
  ["carrot", "carrot", "mrkev", n(41, 0.9, 9.6, 0.2, 2.8, 4.7, 0.2)],
  ["broccoli", "broccoli", "brokolice", n(35, 2.4, 7.2, 0.4, 3.3, 1.4, 0)],
  ["lentils", "cooked lentils", "vařená čočka", n(116, 9, 20, 0.4, 7.9, 1.8, 0)],
  ["fried_cheese", "fried breaded cheese", "smažený sýr", n(330, 17, 17, 22, 0.8, 1, 1.8), ["smažák"]],
  ["edam", "edam cheese", "eidam", n(260, 27, 0, 16, 0, 0, 1.8), ["cheese", "sýr"]],
  ["ham", "ham", "šunka", n(110, 18, 1.5, 3.5, 0, 1, 2.3)],
  ["egg_boiled", "boiled egg", "vařené vejce", n(155, 12.6, 1.1, 10.6, 0, 1.1, 0.3), ["egg"]],
  ["egg_fried", "fried egg", "volské oko", n(196, 13.6, 0.8, 15.3, 0, 0.4, 0.5), ["smažené vejce"]],
  ["quark", "quark (semi-fat)", "polotučný tvaroh", n(115, 12.5, 3.5, 5, 0, 3.5, 0.1), ["tvaroh"]],
  ["yogurt", "plain yogurt", "bílý jogurt", n(61, 3.5, 4.7, 3.3, 0, 4.7, 0.1)],
  ["apple", "apple", "jablko", n(52, 0.3, 13.8, 0.2, 2.4, 10.4, 0)],
  ["banana", "banana", "banán", n(89, 1.1, 22.8, 0.3, 2.6, 12.2, 0)],
  ["potato_soup", "potato soup", "bramboračka", n(60, 1.5, 8, 2.5, 1, 1, 0.8)],
  ["butter", "butter", "máslo", n(717, 0.9, 0.1, 81, 0, 0.1, 0)],
  ["oil_sunflower", "sunflower oil", "slunečnicový olej", n(884, 0, 0, 100), ["oil", "vegetable oil", "olej"]],
  ["lard", "lard", "sádlo", n(900, 0, 0, 100)],
];

export const SEED_FOODS: readonly FoodEntry[] = rows.map(([id, name, name_cs, per100g, aliases]) => ({
  id, name, name_cs, per100g, source: SRC, ...(aliases ? { aliases } : {}),
}));
