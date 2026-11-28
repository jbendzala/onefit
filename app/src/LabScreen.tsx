import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { ModelInfo, Photo, RunState } from "./types";
import { resultTotals as totals, totalGrams } from "./nutrition";
import { c, radius } from "./theme";
import { notify } from "./notify";

interface Props {
  serverOk: boolean | null;
  serverError: string;
  apiUrl: string;
  models: ModelInfo[];
  photo: Photo | null;
  description: string;
  plateWeight: string;
  runs: Record<string, RunState>;
  onTakePhoto: () => void;
  onPickPhoto: () => void;
  onDescription: (s: string) => void;
  onPlateWeight: (s: string) => void;
  onRun: (modelId: string) => void;
  onRunAll: () => void;
  onOpen: (modelId: string) => void;
  onRefresh: () => void;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function LabScreen(p: Props) {
  const available = p.models.filter((m) => m.available);
  const anyRunning = Object.values(p.runs).some((r) => r.status === "running");
  const finished = p.models.filter((m) => p.runs[m.id]?.status === "done");

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>Model lab</Text>
      <Pressable onPress={p.onRefresh} style={s.status}>
        <View style={[s.dot, { backgroundColor: p.serverOk ? c.accent : p.serverOk === null ? c.muted : c.danger }]} />
        <Text style={s.muted} numberOfLines={3}>
          {p.serverOk === null ? "Připojuji…" : p.serverOk ? `Připojeno: ${p.apiUrl}` : `Nedostupné (${p.apiUrl}): ${p.serverError}. Klepni pro obnovení.`}
        </Text>
      </Pressable>

      {/* photo */}
      <View style={s.card}>
        {p.photo ? (
          <Image source={{ uri: p.photo.uri }} style={[s.photo, { aspectRatio: p.photo.width / p.photo.height || 4 / 3 }]} resizeMode="cover" />
        ) : (
          <View style={[s.photo, s.photoEmpty]}>
            <Text style={s.muted}>Vyfoť jídlo nebo vyber fotku z galerie</Text>
          </View>
        )}
        <View style={s.row}>
          <Btn label="📷  Vyfotit" onPress={p.onTakePhoto} flex />
          <Btn label="🖼  Galerie" onPress={p.onPickPhoto} flex />
        </View>
      </View>

      {/* optional inputs */}
      <View style={s.card}>
        <Text style={s.label}>Popis (volitelné)</Text>
        <TextInput style={s.input} value={p.description} onChangeText={p.onDescription} placeholder="např. svíčková, 4 knedlíky" placeholderTextColor={c.muted} />
        <Text style={[s.label, { marginTop: 10 }]}>Váha jídla v gramech (volitelné)</Text>
        <TextInput style={s.input} value={p.plateWeight} onChangeText={(t) => p.onPlateWeight(t.replace(/[^\d]/g, ""))} placeholder="bez talíře, např. 520" placeholderTextColor={c.muted} keyboardType="number-pad" />
        <Text style={s.hint}>Popis i váha se pošlou až při dalším spuštění modelu.</Text>
      </View>

      {/* models */}
      <View style={s.sectionHead}>
        <Text style={s.h2}>Modely</Text>
        <Btn
          label={anyRunning ? "Běží…" : `Spustit všechny (${available.length})`}
          onPress={p.onRunAll}
          primary
          disabled={!p.photo || anyRunning || !available.length}
        />
      </View>
      <View style={s.grid}>
        {p.models.map((m) => (
          <ModelCard key={m.id} model={m} run={p.runs[m.id]} hasPhoto={!!p.photo} onRun={() => p.onRun(m.id)} onOpen={() => p.onOpen(m.id)} />
        ))}
      </View>

      {/* comparison */}
      {finished.length > 0 && (
        <View style={s.card}>
          <Text style={s.h2}>Porovnání</Text>
          <View style={[s.tr, s.trHead]}>
            <Text style={[s.td, s.tdModel, s.th]}>Model</Text>
            <Text style={[s.td, s.th]}>Položek</Text>
            <Text style={[s.td, s.th]}>Gramů</Text>
            <Text style={[s.td, s.th]}>kcal</Text>
            <Text style={[s.td, s.th]}>Čas</Text>
          </View>
          {finished.map((m) => {
            const r = (p.runs[m.id] as Extract<RunState, { status: "done" }>).result;
            return (
              <Pressable key={m.id} style={s.tr} onPress={() => p.onOpen(m.id)}>
                <Text style={[s.td, s.tdModel]} numberOfLines={1}>{m.label}</Text>
                <Text style={s.td}>{r.ok ? r.items.length : "–"}</Text>
                <Text style={s.td}>{r.ok ? Math.round(totalGrams(r.items)) : "–"}</Text>
                <Text style={[s.td, { fontWeight: "600" }]}>{r.ok ? Math.round(totals(r.items).kcal) : "chyba"}</Text>
                <Text style={s.td}>{secs(r.latencyMs)}</Text>
              </Pressable>
            );
          })}
          <Text style={s.hint}>Klepni na řádek pro detail a úpravu gramů. Kalorie jsou z provizorní tabulky, berte je orientačně.</Text>
        </View>
      )}
    </ScrollView>
  );
}

function ModelCard({ model, run, hasPhoto, onRun, onOpen }: { model: ModelInfo; run?: RunState; hasPhoto: boolean; onRun: () => void; onOpen: () => void }) {
  const disabled = !model.available || !hasPhoto || run?.status === "running";
  const done = run?.status === "done" ? run.result : null;
  const press = () => {
    if (!model.available) return notify(model.label, `Chybí ${model.missingKey} v souboru .env`);
    if (done) return onOpen();
    if (!hasPhoto) return notify("Nejdřív fotka", "Vyfoť jídlo nebo vyber fotku.");
    onRun();
  };
  return (
    <Pressable onPress={press} style={({ pressed }) => [s.model, !model.available && s.modelOff, pressed && { opacity: 0.7 }]}>
      <Text style={s.modelName}>{model.label}</Text>
      <Text style={s.modelMeta}>{model.provider} · {model.tier === "small" ? "malý" : "velký"}</Text>
      <View style={s.modelState}>
        {!model.available ? (
          <Text style={[s.modelMeta, { color: c.warn }]}>chybí klíč</Text>
        ) : run?.status === "running" ? (
          <ActivityIndicator color={c.accent} />
        ) : run?.status === "error" ? (
          <Text style={[s.modelMeta, { color: c.danger }]} numberOfLines={2}>{run.error}</Text>
        ) : done && !done.ok ? (
          <Text style={[s.modelMeta, { color: c.danger }]} numberOfLines={2}>{done.error}</Text>
        ) : done ? (
          <Text style={s.modelResult}>{Math.round(totals(done.items).kcal)} kcal · {secs(done.latencyMs)}</Text>
        ) : (
          <Text style={[s.modelMeta, { color: hasPhoto ? c.accent : c.muted }]}>Spustit ›</Text>
        )}
      </View>
      {(done || run?.status === "error") && !disabled && (
        <Pressable onPress={onRun} hitSlop={8} style={s.rerun}>
          <Text style={s.rerunText}>↻</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

export function Btn({ label, onPress, primary, disabled, flex }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean; flex?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.btn, primary && s.btnPrimary, flex && { flex: 1 }, (disabled || pressed) && { opacity: disabled ? 0.4 : 0.7 }]}
    >
      <Text style={[s.btnText, primary && { color: "#fff" }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 48, gap: 12 },
  title: { fontSize: 28, fontWeight: "700", color: c.text },
  status: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  muted: { color: c.muted, fontSize: 13, flexShrink: 1 },
  card: { backgroundColor: c.card, borderRadius: radius, padding: 12, gap: 10, borderWidth: 1, borderColor: c.line },
  photo: { width: "100%", borderRadius: 10, backgroundColor: c.bg },
  photoEmpty: { aspectRatio: 4 / 3, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", gap: 10 },
  label: { fontSize: 13, color: c.muted, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.text, marginTop: 4 },
  hint: { fontSize: 12, color: c.muted },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  h2: { fontSize: 18, fontWeight: "700", color: c.text },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  model: { width: "48.5%", backgroundColor: c.card, borderRadius: radius, padding: 12, borderWidth: 1, borderColor: c.line, minHeight: 96 },
  modelOff: { backgroundColor: c.bg },
  modelName: { fontSize: 15, fontWeight: "700", color: c.text, paddingRight: 20 },
  modelMeta: { fontSize: 12, color: c.muted, marginTop: 2 },
  modelState: { marginTop: "auto", paddingTop: 8, minHeight: 28, justifyContent: "flex-end" },
  modelResult: { fontSize: 14, fontWeight: "600", color: c.accent },
  rerun: { position: "absolute", top: 8, right: 10 },
  rerunText: { fontSize: 18, color: c.muted },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: c.bg, borderWidth: 1, borderColor: c.line, alignItems: "center" },
  btnPrimary: { backgroundColor: c.accent, borderColor: c.accent },
  btnText: { fontSize: 15, fontWeight: "600", color: c.text },
  tr: { flexDirection: "row", paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line },
  trHead: { borderTopWidth: 0 },
  th: { color: c.muted, fontSize: 12, fontWeight: "600" },
  td: { flex: 1, fontSize: 14, color: c.text, textAlign: "right" },
  tdModel: { flex: 2.2, textAlign: "left" },
});
