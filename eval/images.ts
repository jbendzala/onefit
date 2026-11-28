import sharp from "sharp";
import type { ImageInput } from "../shared/providers/index.ts";

const cache = new Map<string, Promise<ImageInput>>();

/** Long edge ~1024 px, JPEG q85, EXIF rotation applied. Same preprocessing for every model. */
export function loadImage(path: string, longEdge = 1024): Promise<ImageInput> {
  const key = `${path}@${longEdge}`;
  let p = cache.get(key);
  if (!p) {
    p = sharp(path)
      .rotate()
      .resize(longEdge, longEdge, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer()
      .then((buf) => ({ mediaType: "image/jpeg" as const, base64: buf.toString("base64") }));
    cache.set(key, p);
  }
  return p;
}
