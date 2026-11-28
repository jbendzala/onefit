import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Slider from "@react-native-community/slider";
import type { AnalyzeResult, ModelInfo, Photo, ResultItem } from "./types";
import { totals, totalGrams } from "./nutrition";
import { Btn } from "./LabScreen";
import { c, radius } from "./theme";

interface Props {
  model: ModelInfo;
  result: AnalyzeResult;
  photo: Photo | null;
  onBack: () => void;
}

const METHOD_CS: Record<string, string> = {
  raw: "syrové", boiled: "vařené", steamed: "dušené v páře", simmered: "na mírném ohni", stewed: "dušené",
  braised: "dušené", fried: "smažené", deep_fried: "fritované", sauteed: "restované", roasted: "pečené",
  baked: "zapečené", grilled: "grilované", mashed: "kaše", unknown: "",
};

export function DetailScreen({ model, result, photo, onBack }: Props) {
  const [items, setItems] = useState<ResultItem[]>(result.items);
  const [showJson, setShowJson] = useState(false);
  const t = useMemo(() => totals(items), [items]);
  const edited = items !== result.items;

  const setGrams = (i: number, g: number) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, grams: Math.max(0, Math.round(g)) } : x)));
  const remove = (i: number) => setItems((xs) => xs.filter((_, j) => j !== i));

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Pressable onPress={onBack} hitSlop={10}><Text style={s.back}>‹ Zpět</Text></Pressable>
      <Text style={s.title}>{model.label}</Text>
      <Text style={s.muted}>
        {(result.latencyMs / 1000).toFixed(1)} s
        {result.costUsd !== null ? ` · $${result.costUsd.toFixed(4)}` : ""}
        {result.usage ? ` · ${result.usage.inputTokens}/${result.usage.outputTokens} tok` : ""}
        {result.modelVersion ? ` · ${result.modelVersion}` : ""}
      </Text>

      {photo && <Image source={{ uri: photo.uri }} style={[s.photo, { aspectRatio: photo.width / photo.height || 4 / 3 }]} />}

      {!result.ok ? (
        <View style={[s.banner, { backgroundColor: c.dangerSoft }]}><Text style={{ color: c.danger }}>{result.error}</Text></View>
      ) : (
        <>
          {/* totals */}
          <View style={s.card}>
            <View style={s.kcalRow}>
              <Text style={s.kcal}>{Math.round(t.kcal)}</Text>
              <Text style={s.kcalUnit}>kcal · {Math.round(totalGrams(items))} g</Text>
            </View>
            <View style={s.macros}>
              <Macro label="Bílkoviny" g={t.protein_g} />
              <Macro label="Sacharidy" g={t.carbs_g} />
              <Macro label="Tuky" g={t.fat_g} />
              <Macro label="Vláknina" g={t.fiber_g} />
            </View>
            <Text style={s.hint}>Odhad AI, ne přesná hodnota. Hodnoty z provizorní tabulky.</Text>
          </View>

          {result.rescaledToG && <Banner kind="info" text={`Gramy přepočítány na zadanou váhu ${result.rescaledToG} g (poměr ponechán podle modelu).`} />}
          {result.repaired && <Banner kind="warn" text="Výstup modelu nebyl validní a musel být opraven." />}
          {result.fatSuggestion && !items.some((i) => i.isAddedFat) && (
            <View style={[s.banner, { backgroundColor: c.warnSoft, flexDirection: "row", alignItems: "center", gap: 10 }]}>
              <Text style={{ color: c.warn, flex: 1 }}>Smažené nebo pečené jídlo: přidat ~{result.fatSuggestion.grams} g oleje?</Text>
              <Btn label="Přidat" onPress={() => setItems((xs) => [...xs, {
                name: result.fatSuggestion!.type, name_cs: "slunečnicový olej", grams: result.fatSuggestion!.grams,
                cooking_method: "unknown", confidence: 0.4, isAddedFat: true,
                food: { id: "oil_sunflower", name: "sunflower oil", name_cs: "slunečnicový olej", per100g: { kcal: 884, protein_g: 0, carbs_g: 0, fat_g: 100, fiber_g: 0, sugar_g: 0, salt_g: 0 } },
              }])} />
            </View>
          )}

          {/* items */}
          <View style={s.headRow}>
            <Text style={s.h2}>Suroviny ({items.length})</Text>
            {edited && <Pressable onPress={() => setItems(result.items)}><Text style={s.link}>Obnovit odhad AI</Text></Pressable>}
          </View>
          {items.map((it, i) => (
            <ItemRow key={`${it.name}-${i}`} item={it} original={result.items.find((o) => o.name === it.name)?.grams} onGrams={(g) => setGrams(i, g)} onRemove={() => remove(i)} />
          ))}
          {items.length === 0 && <Text style={s.muted}>Model nenašel žádné jídlo.</Text>}

          {result.notes ? <Banner kind="info" text={`Poznámka modelu: ${result.notes}`} /> : null}
        </>
      )}

      <Pressable onPress={() => setShowJson((v) => !v)}><Text style={s.link}>{showJson ? "Skrýt" : "Zobrazit"} JSON odpověď</Text></Pressable>
      {showJson && <Text style={s.json}>{JSON.stringify(result.rawAnalysis ?? result, null, 2)}</Text>}
    </ScrollView>
  );
}

function ItemRow({ item, original, onGrams, onRemove }: { item: ResultItem; original?: number; onGrams: (g: number) => void; onRemove: () => void }) {
  const max = Math.max(300, Math.ceil(((original ?? item.grams) * 2.5) / 50) * 50);
  const kcal = item.food ? (item.food.per100g.kcal * item.grams) / 100 : null;
  return (
    <View style={s.card}>
      <View style={s.itemHead}>
        <View style={{ flex: 1 }}>
          <Text style={s.itemName}>{item.name_cs}{item.isAddedFat ? "  (tuk na vaření)" : ""}</Text>
          <Text style={s.muted}>
            {item.name}{METHOD_CS[item.cooking_method] ? ` · ${METHOD_CS[item.cooking_method]}` : ""} · jistota {Math.round(item.confidence * 100)} %
          </Text>
        </View>
        <Pressable onPress={onRemove} hitSlop={10}><Text style={s.remove}>✕</Text></Pressable>
      </View>
      <View style={s.sliderRow}>
        <Slider
          style={{ flex: 1, height: 36 }}
          minimumValue={0}
          maximumValue={max}
          step={5}
          value={item.grams}
          onValueChange={onGrams}
          minimumTrackTintColor={c.accent}
          maximumTrackTintColor={c.line}
          thumbTintColor={c.accent}
        />
        <TextInput
          style={s.gramsInput}
          value={String(item.grams)}
          onChangeText={(v) => onGrams(Number(v.replace(/[^\d]/g, "")) || 0)}
          keyboardType="number-pad"
          selectTextOnFocus
        />
        <Text style={s.muted}>g</Text>
      </View>
      <Text style={item.food ? s.muted : [s.muted, { color: c.warn }]}>
        {item.food ? `${Math.round(kcal!)} kcal · ${item.food.name_cs} (${item.food.per100g.kcal} kcal/100 g)` : "Není v databázi, kalorie se nepočítají."}
        {original !== undefined && original !== item.grams ? ` · AI: ${original} g` : ""}
      </Text>
    </View>
  );
}

const Macro = ({ label, g }: { label: string; g: number }) => (
  <View style={s.macro}>
    <Text style={s.macroVal}>{g.toFixed(g < 10 ? 1 : 0)} g</Text>
    <Text style={s.macroLabel}>{label}</Text>
  </View>
);

const Banner = ({ kind, text }: { kind: "info" | "warn"; text: string }) => (
  <View style={[s.banner, { backgroundColor: kind === "warn" ? c.warnSoft : c.accentSoft }]}>
    <Text style={{ color: kind === "warn" ? c.warn : c.accent }}>{text}</Text>
  </View>
);

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 48, gap: 12 },
  back: { fontSize: 16, color: c.accent, fontWeight: "600" },
  title: { fontSize: 26, fontWeight: "700", color: c.text },
  muted: { color: c.muted, fontSize: 13 },
  hint: { fontSize: 12, color: c.muted },
  photo: { width: "100%", borderRadius: radius, backgroundColor: c.bg },
  card: { backgroundColor: c.card, borderRadius: radius, padding: 12, gap: 6, borderWidth: 1, borderColor: c.line },
  banner: { borderRadius: 10, padding: 12 },
  kcalRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  kcal: { fontSize: 40, fontWeight: "800", color: c.text },
  kcalUnit: { fontSize: 15, color: c.muted },
  macros: { flexDirection: "row", gap: 8 },
  macro: { flex: 1, backgroundColor: c.bg, borderRadius: 10, padding: 8 },
  macroVal: { fontSize: 16, fontWeight: "700", color: c.text },
  macroLabel: { fontSize: 11, color: c.muted },
  headRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  h2: { fontSize: 18, fontWeight: "700", color: c.text },
  link: { color: c.accent, fontWeight: "600", fontSize: 14 },
  itemHead: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  itemName: { fontSize: 16, fontWeight: "600", color: c.text },
  remove: { fontSize: 16, color: c.muted, padding: 2 },
  sliderRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  gramsInput: { width: 64, borderWidth: 1, borderColor: c.line, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8, fontSize: 16, textAlign: "right", color: c.text },
  json: { fontFamily: "Courier", fontSize: 11, color: c.text, backgroundColor: c.card, padding: 10, borderRadius: 10 },
});
