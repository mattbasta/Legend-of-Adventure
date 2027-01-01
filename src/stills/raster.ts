/** A picture in memory: four bytes for each pixel, which are its RGBA. */
export interface Raster {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

export const createRaster = (width: number, height: number): Raster => ({
  width,
  height,
  data: new Uint8Array(width * height * 4),
});

/** Makes every pixel a square of `scale` by `scale`. */
export function enlarge(raster: Raster, scale: number): Raster {
  if (scale === 1) return raster;
  const result = createRaster(raster.width * scale, raster.height * scale);
  const from = new Uint32Array(raster.data.buffer);
  const to = new Uint32Array(result.data.buffer);
  for (let y = 0; y < result.height; y++) {
    const row = Math.floor(y / scale) * raster.width;
    for (let x = 0; x < result.width; x++) {
      to[y * result.width + x] = from[row + Math.floor(x / scale)]!;
    }
  }
  return result;
}
