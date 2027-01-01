import type { Color, Paint } from "../shared/scene.ts";
import type { Size } from "../shared/sheets.ts";
import { createRaster, type Raster } from "./raster.ts";

/**
 * Paints a scene, which comes down to copying pixels. Nothing is scaled, and the
 * only sums are for what lets through some of what is behind it.
 *
 * Scenes start with a fill that covers everything, so the result is opaque.
 */
export function paint(
  paints: Iterable<Paint>,
  { width, height }: Size,
  images: ReadonlyMap<string, Raster>,
): Raster {
  const canvas = createRaster(width, height);
  const pixels = new Uint32Array(canvas.data.buffer);

  for (const item of paints) {
    // The part of it that is on the canvas.
    const left = Math.max(item.x, 0);
    const top = Math.max(item.y, 0);
    const right = Math.min(item.x + item.width, width);
    const bottom = Math.min(item.y + item.height, height);

    if (item.kind === "fill") {
      const { r, g, b, a } = item.color;
      if (a === 255) {
        // Much faster, and every scene has one that covers it all.
        const [pixel] = new Uint32Array(new Uint8Array([r, g, b, a]).buffer);
        for (let y = top; y < bottom; y++) {
          pixels.fill(pixel!, y * width + left, y * width + right);
        }
        continue;
      }
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          blend(canvas.data, (y * width + x) * 4, item.color);
        }
      }
      continue;
    }

    const image = images.get(item.sheet);
    if (!image) {
      throw new Error(`no such sheet: ${item.sheet}`);
    }
    const source = new Uint32Array(image.data.buffer);
    for (let y = top; y < bottom; y++) {
      const row = (item.fromY + y - item.y) * image.width;
      for (let x = left; x < right; x++) {
        const from = row + item.fromX + x - item.x;
        const a = image.data[from * 4 + 3]!;
        if (a === 255) {
          pixels[y * width + x] = source[from]!;
        } else if (a > 0) {
          const r = image.data[from * 4]!;
          const g = image.data[from * 4 + 1]!;
          const b = image.data[from * 4 + 2]!;
          blend(canvas.data, (y * width + x) * 4, { r, g, b, a });
        }
      }
    }
  }
  return canvas;
}

/** Puts a color over the pixel at `at`, which has to be opaque already. */
function blend(data: Uint8Array, at: number, { r, g, b, a }: Color): void {
  const mix = (over: number, under: number) =>
    Math.round((over * a + under * (255 - a)) / 255);
  data[at] = mix(r, data[at]!);
  data[at + 1] = mix(g, data[at + 1]!);
  data[at + 2] = mix(b, data[at + 2]!);
  data[at + 3] = 255;
}
