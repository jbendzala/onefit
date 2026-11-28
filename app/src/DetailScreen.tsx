import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Slider from "@react-native-community/slider";
import type { AnalyzeResult, EditItem, FoodOption, ModelInfo, Nutrients, Photo } from "./types";
import { toEditItem, totals, totalGrams, zero } from "./nutrition";
import { saveMeal, searchFoods } from "./api";
import { Btn } from "./LabScreen";
import { c, radius } from "./theme";

interface Props {
  model: ModelInfo;
  result: AnalyzeResult;
  photo: Photo | null;
  description: string;
  plateWeightG: number | undefined;
  onBack: () => void;
}

const METHOD_CS: Record<string, string> = {
  raw: "syrové", boiled: "vařené", steamed: "v páře", simmered: "na mírném ohni", stewed: "dušené",
  braised: "dušené", fried: "smažené", deep_fried: "fritované", sauteed: "restované", roasted: "pečené",
  baked: "zapečené", grilled: "grilované", mashed: "kaše", unknown: "",
};

const OIL: FoodOption = {
  id: "oil_sunflower", name: "sunflower oil", name_cs: "slunečnicový olej",
  per100g: { kcal: 884, protein_g: 0, carbs_g: 0, fat_g: 100, fiber_g: 0, sugar_g: 0, salt_g: 0 },
};

let nextKey = 0;

export function DetailScreen({ model, result, photo, description, plateWeightG, onBack }: Props) {
  const initial = useMemo(() => result.items.map(toEditItem), [result]);
  const [items, setItems] = useState<EditItem[]>(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [save, setSave] = useState<{ state: "idle" | "saving" | "saved" | "error"; msg?: string }>({ state: "idle" });
  const t = useMemo(() => totals(items), [items]);
  const edited = items !== initial;
  const missing = items.filter((i) => !i.per100g);

  const update = (key: string, patch: Partial<EditItem>) => {
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    if (save.state === "saved") setSave({ state: "idle" });
  };
  const remove = (key: string) => setItems((xs) => xs.filter((x) => x.key !== key));
  const add = (food?: FoodOption, grams = 100, isAddedFat = false) => {
    const key = `user-${nextKey++}`;
    setItems((xs) => [...xs, {
      key, aiIndex: null, name: food?.name ?? "", name_cs: food?.name_cs ?? "", cooking_method: "unknown", confidence: null,
      grams, gramsAi: null, isAddedFat, source: food ? "db" : "none", foodId: food?.id ?? null, foodLabel: food?.name_cs ?? null,
      per100g: food?.per100g ?? null, per100gAi: null,
    }]);
    if (!food) setEditing(key);
  };

  const doSave = async () => {
    if (missing.length) {
      setSave({ state: "error", msg: `Doplň hodnoty u: ${missing.map((m) => m.name_cs || "nová surovina").join(", ")}` });
      return;
    }
    setSave({ state: "saving" });
    const kept = new Set(items.map((i) => i.aiIndex));
    const removed = result.items.map(toEditItem).filter((i) => !kept.has(i.aiIndex));
    try {
      const res = await saveMeal({
        modelId: result.modelId,
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        latencyMs: result.latencyMs,
        costUsd: result.costUsd,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(plateWeightG ? { plateWeightG } : {}),
        aiOutput: result.rawAnalysis ?? {},
        photoBase64: photo?.base64,
        items: [...items.map((i) => ({ ...i, removed: false })), ...removed.map((i) => ({ ...i, removed: true }))].map((i) => ({
          name: i.name || i.name_cs,
          name_cs: i.name_cs || i.name,
          cooking_method: i.cooking_method,
          ...(i.confidence !== null ? { confidence: i.confidence } : {}),
          grams_ai: i.gramsAi,
          grams: i.grams,
          removed: i.removed,
          is_added_fat: i.isAddedFat,
          nutrient_source: i.source === "none" ? "user" : i.source,
          food_id: i.foodId,
          per100g: i.per100g ?? zero(),
          per100g_ai: i.per100gAi,
        })),
      });
      setSave({ state: "saved", msg: `Uloženo (${res.id.slice(0, 8)})` });
    } catch (e) {
      setSave({ state: "error", msg: (e as Error).message });
    }
  };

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
            <Text style={s.hint}>Odhad, ne přesná hodnota.{missing.length ? ` ${missing.length} surovin(a) zatím bez hodnot.` : ""}</Text>
          </View>

          {result.rescaledToG ? <Banner kind="info" text={`Gramy přepočítány na zadanou váhu ${result.rescaledToG} g (poměr ponechán podle modelu).`} /> : null}
          {result.repaired ? <Banner kind="warn" text="Výstup modelu nebyl validní a musel být opraven." /> : null}
          {result.fatSuggestion && !items.some((i) => i.isAddedFat) && (
            <View style={[s.banner, s.bannerRow, { backgroundColor: c.warnSoft }]}>
              <Text style={{ color: c.warn, flex: 1 }}>Smažené nebo pečené jídlo: přidat ~{result.fatSuggestion.grams} g oleje?</Text>
              <Btn label="Přidat" onPress={() => add(OIL, result.fatSuggestion!.grams, true)} />
            </View>
          )}

          <View style={s.headRow}>
            <Text style={s.h2}>Suroviny ({items.length})</Text>
            {edited && <Pressable onPress={() => { setItems(initial); setEditing(null); }}><Text style={s.link}>Obnovit odhad AI</Text></Pressable>}
          </View>
          {items.map((it) => (
            <ItemRow
              key={it.key}
              item={it}
              isEditing={editing === it.key}
              onToggleEdit={() => setEditing((k) => (k === it.key ? null : it.key))}
              onChange={(patch) => update(it.key, patch)}
              onRemove={() => remove(it.key)}
            />
          ))}
          {items.length === 0 && <Text style={s.muted}>Model nenašel žádné jídlo.</Text>}
          <Btn label="+ Přidat surovinu" onPress={() => add()} />

          {result.notes ? <Banner kind="info" text={`Poznámka modelu: ${result.notes}`} /> : null}

          <View style={{ gap: 8, marginTop: 4 }}>
            {save.state === "saving" ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Btn label={save.state === "saved" ? "Uloženo ✓" : "Uložit jídlo"} onPress={doSave} primary disabled={save.state === "saved"} />
            )}
            {save.msg && save.state !== "saving" ? (
              <Text style={{ color: save.state === "error" ? c.danger : c.accent, textAlign: "center" }}>{save.msg}</Text>
            ) : null}
          </View>
        </>
      )}

      <Pressable onPress={() => setShowJson((v) => !v)}><Text style={s.link}>{showJson ? "Skrýt" : "Zobrazit"} JSON odpověď</Text></Pressable>
      {showJson && <Text style={s.json}>{JSON.stringify(result.rawAnalysis ?? result, null, 2)}</Text>}
    </ScrollView>
  );
}

function sourceLine(it: EditItem): { text: string; color: string } {
  const per = it.per100g ? `${Math.round(it.per100g.kcal)} kcal/100 g` : "";
  switch (it.source) {
    case "db": return { text: `Tabulka: ${it.foodLabel} · ${per}`, color: c.muted };
    case "ai": return { text: `Odhad AI (není v tabulce) · ${per}`, color: c.warn };
    case "user": return { text: `Upraveno ručně · ${per}`, color: c.accent };
    default: return { text: "Chybí hodnoty. Klepni na Upravit.", color: c.danger };
  }
}

function ItemRow({ item, isEditing, onToggleEdit, onChange, onRemove }: {
  item: EditItem; isEditing: boolean; onToggleEdit: () => void; onChange: (p: Partial<EditItem>) => void; onRemove: () => void;
}) {
  const ref = item.gramsAi ?? item.grams;
  const max = Math.max(300, Math.ceil((ref * 2.5) / 50) * 50);
  const kcal = item.per100g ? (item.per100g.kcal * item.grams) / 100 : null;
  const src = sourceLine(item);
  return (
    <View style={s.card}>
      <View style={s.itemHead}>
        <View style={{ flex: 1 }}>
          <Text style={s.itemName}>{item.name_cs || "Nová surovina"}{item.isAddedFat ? "  (tuk na vaření)" : ""}</Text>
          <Text style={s.muted}>
            {[item.name, METHOD_CS[item.cooking_method], item.confidence !== null ? `jistota ${Math.round(item.confidence * 100)} %` : "přidáno ručně"].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Pressable onPress={onToggleEdit} hitSlop={8}><Text style={s.link}>{isEditing ? "Hotovo" : "Upravit"}</Text></Pressable>
        <Pressable onPress={onRemove} hitSlop={10}><Text style={s.remove}>✕</Text></Pressable>
      </View>
      <View style={s.sliderRow}>
        <Slider
          style={{ flex: 1, height: 36 }}
          minimumValue={0}
          maximumValue={max}
          step={5}
          value={item.grams}
          onValueChange={(g) => onChange({ grams: Math.round(g) })}
          minimumTrackTintColor={c.accent}
          maximumTrackTintColor={c.line}
          thumbTintColor={c.accent}
        />
        <NumField value={item.grams} onChange={(g) => onChange({ grams: Math.round(g) })} width={64} />
        <Text style={s.muted}>g</Text>
      </View>
      <Text style={[s.small, { color: src.color }]}>
        {kcal !== null ? `${Math.round(kcal)} kcal · ` : ""}{src.text}
        {item.gramsAi !== null && item.gramsAi !== item.grams ? ` · AI: ${item.gramsAi} g` : ""}
      </Text>
      {isEditing && <Editor item={item} onChange={onChange} />}
    </View>
  );
}

const FIELDS: Array<[keyof Nutrients, string]> = [["kcal", "kcal"], ["protein_g", "Bílk. g"], ["carbs_g", "Sach. g"], ["fat_g", "Tuky g"]];

function Editor({ item, onChange }: { item: EditItem; onChange: (p: Partial<EditItem>) => void }) {
  const [q, setQ] = useState(item.foodLabel ? "" : item.name_cs);
  const [hits, setHits] = useState<FoodOption[]>([]);
  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const h = setTimeout(() => searchFoods(q).then(setHits, () => setHits([])), 250);
    return () => clearTimeout(h);
  }, [q]);

  const setNutrient = (k: keyof Nutrients, v: number) =>
    onChange({ per100g: { ...(item.per100g ?? zero()), [k]: v }, source: "user", foodId: null, foodLabel: null });

  return (
    <View style={s.editor}>
      <Text style={s.label}>Název</Text>
      <TextInput style={s.input} value={item.name_cs} onChangeText={(v) => onChange({ name_cs: v })} placeholder="např. kuřecí prsa" placeholderTextColor={c.muted} />

      <Text style={s.label}>Vybrat z tabulky</Text>
      <TextInput style={s.input} value={q} onChangeText={setQ} placeholder="hledat…" placeholderTextColor={c.muted} autoCorrect={false} />
      {hits.map((f) => (
        <Pressable
          key={f.id}
          style={s.hit}
          onPress={() => {
            onChange({ source: "db", foodId: f.id, foodLabel: f.name_cs, per100g: f.per100g, ...(item.name_cs ? {} : { name_cs: f.name_cs, name: f.name }) });
            setQ("");
          }}
        >
          <Text style={{ color: c.text, flex: 1 }}>{f.name_cs}</Text>
          <Text style={s.muted}>{f.per100g.kcal} kcal</Text>
        </Pressable>
      ))}

      <Text style={s.label}>Nebo zadej hodnoty na 100 g</Text>
      <View style={s.nutRow}>
        {FIELDS.map(([k, label]) => (
          <View key={k} style={{ flex: 1 }}>
            <NumField value={item.per100g?.[k] ?? 0} onChange={(v) => setNutrient(k, v)} />
            <Text style={s.nutLabel}>{label}</Text>
          </View>
        ))}
      </View>
      {item.per100gAi && item.source !== "ai" ? (
        <Pressable onPress={() => onChange({ per100g: item.per100gAi, source: "ai", foodId: null, foodLabel: null })}>
          <Text style={s.link}>Použít odhad AI ({Math.round(item.per100gAi.kcal)} kcal/100 g)</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Numeric input that keeps the typed text (decimals, comma) while editing. */
function NumField({ value, onChange, width }: { value: number; onChange: (v: number) => void; width?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text.replace(",", ".")) !== value) setText(String(Math.round(value * 10) / 10));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <TextInput
      style={[s.numInput, width ? { width } : null]}
      value={text}
      onChangeText={(v) => {
        const clean = v.replace(/[^\d.,]/g, "");
        setText(clean);
        const n = Number(clean.replace(",", "."));
        if (Number.isFinite(n)) onChange(n);
      }}
      keyboardType="decimal-pad"
      selectTextOnFocus
    />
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
  page: { padding: 16, paddingBottom: 64, gap: 12 },
  back: { fontSize: 16, color: c.accent, fontWeight: "600" },
  title: { fontSize: 26, fontWeight: "700", color: c.text },
  muted: { color: c.muted, fontSize: 13 },
  small: { fontSize: 13 },
  hint: { fontSize: 12, color: c.muted },
  label: { fontSize: 12, color: c.muted, fontWeight: "600", marginTop: 6 },
  photo: { width: "100%", borderRadius: radius, backgroundColor: c.bg },
  card: { backgroundColor: c.card, borderRadius: radius, padding: 12, gap: 6, borderWidth: 1, borderColor: c.line },
  banner: { borderRadius: 10, padding: 12 },
  bannerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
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
  itemHead: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  itemName: { fontSize: 16, fontWeight: "600", color: c.text },
  remove: { fontSize: 16, color: c.muted, padding: 2 },
  sliderRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  numInput: { borderWidth: 1, borderColor: c.line, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8, fontSize: 16, textAlign: "right", color: c.text },
  editor: { borderTopWidth: 1, borderTopColor: c.line, marginTop: 6, paddingTop: 6, gap: 4 },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, color: c.text },
  hit: { flexDirection: "row", paddingVertical: 8, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.line },
  nutRow: { flexDirection: "row", gap: 6 },
  nutLabel: { fontSize: 11, color: c.muted, textAlign: "center", marginTop: 2 },
  json: { fontFamily: "Courier", fontSize: 11, color: c.text, backgroundColor: c.card, padding: 10, borderRadius: 10 },
});
