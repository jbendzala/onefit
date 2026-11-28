import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { Photo } from "./types";

/** Long edge 1024 px, JPEG. Keeps uploads small; the server applies the same limit. */
async function prepare(asset: ImagePicker.ImagePickerAsset): Promise<Photo> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  const { width, height } = asset;
  // Pass both sides explicitly: the web implementation fails on a null side.
  // Unknown size -> send as is; the server resizes too.
  if (width && height && Math.max(width, height) > 1024) {
    const k = 1024 / Math.max(width, height);
    ctx.resize({ width: Math.round(width * k), height: Math.round(height * k) });
  }
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  if (!out.base64) throw new Error("No image data");
  return { uri: out.uri, base64: out.base64, width: out.width, height: out.height };
}

export async function takePhoto(): Promise<Photo | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error("Bez přístupu k fotoaparátu nelze fotit.");
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
  return res.canceled ? null : prepare(res.assets[0]!);
}

export async function pickPhoto(): Promise<Photo | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  return res.canceled ? null : prepare(res.assets[0]!);
}
