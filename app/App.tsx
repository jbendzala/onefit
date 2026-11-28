import { useCallback, useEffect, useState } from "react";
import { BackHandler, StyleSheet } from "react-native";
import { notify } from "./src/notify";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { analyze, backendLabel, getModels } from "./src/api";
import { pickPhoto, takePhoto } from "./src/photo";
import { LabScreen } from "./src/LabScreen";
import { DetailScreen } from "./src/DetailScreen";
import type { ModelInfo, Photo, RunState } from "./src/types";
import { c } from "./src/theme";

export default function App() {
  const [serverOk, setServerOk] = useState<boolean | null>(null);
  const [serverError, setServerError] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [description, setDescription] = useState("");
  const [plateWeight, setPlateWeight] = useState("");
  const [runs, setRuns] = useState<Record<string, RunState>>({});
  const [openId, setOpenId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setServerOk(null);
    try {
      setModels(await getModels());
      setServerOk(true);
    } catch (e) {
      console.warn("models:", (e as Error).message);
      setServerError((e as Error).message);
      setServerOk(false);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (openId) { setOpenId(null); return true; }
      return false;
    });
    return () => sub.remove();
  }, [openId]);

  const choose = async (fn: () => Promise<Photo | null>) => {
    try {
      const p = await fn();
      if (p) { setPhoto(p); setRuns({}); }
    } catch (e) {
      notify("Fotka", (e as Error).message);
    }
  };

  const run = useCallback(async (modelId: string) => {
    if (!photo) return;
    setRuns((r) => ({ ...r, [modelId]: { status: "running" } }));
    try {
      const w = Number(plateWeight);
      const result = await analyze({
        model: modelId,
        imageBase64: photo.base64,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(w > 0 ? { plateWeightG: w } : {}),
      });
      setRuns((r) => ({ ...r, [modelId]: { status: "done", result } }));
    } catch (e) {
      setRuns((r) => ({ ...r, [modelId]: { status: "error", error: (e as Error).message } }));
    }
  }, [photo, description, plateWeight]);

  const runAll = () => models.filter((m) => m.available).forEach((m) => run(m.id));

  const open = openId ? models.find((m) => m.id === openId) : undefined;
  const openRun = openId ? runs[openId] : undefined;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.root} edges={["top", "left", "right"]}>
        <StatusBar style="dark" />
        {open && openRun?.status === "done" ? (
          <DetailScreen
            key={open.id + openRun.result.latencyMs}
            model={open}
            result={openRun.result}
            photo={photo}
            description={description}
            plateWeightG={Number(plateWeight) > 0 ? Number(plateWeight) : undefined}
            onBack={() => setOpenId(null)}
          />
        ) : (
          <LabScreen
            serverOk={serverOk}
            serverError={serverError}
            apiUrl={backendLabel()}
            models={models}
            photo={photo}
            description={description}
            plateWeight={plateWeight}
            runs={runs}
            onTakePhoto={() => choose(takePhoto)}
            onPickPhoto={() => choose(pickPhoto)}
            onDescription={setDescription}
            onPlateWeight={setPlateWeight}
            onRun={run}
            onRunAll={runAll}
            onOpen={setOpenId}
            onRefresh={refresh}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({ root: { flex: 1, backgroundColor: c.bg } });
