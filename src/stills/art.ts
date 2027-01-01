import * as fs from "node:fs";
import * as path from "node:path";

import {
  cellsOf,
  SHEET_FILES,
  type Sheet,
  type SheetFile,
  sheetOf,
  type Sheets,
} from "../shared/sheets.ts";
import { decodePng } from "./png.ts";
import { createRaster, type Raster } from "./raster.ts";

const WWW = path.join(import.meta.dirname, "../../www");

/** What to draw from: the sheets, and the pixels that are in them. */
export interface Art {
  readonly sheets: Sheets;
  readonly images: ReadonlyMap<string, Raster>;
}

/** Reads all the game's art. Do it once, and keep the result. */
export function loadArt(): Art {
  const sheets = new Map<string, Sheet>();
  const images = new Map<string, Raster>();
  for (const [name, source] of Object.entries(SHEET_FILES)) {
    const image = decodePng(fs.readFileSync(path.join(WWW, source.file)));
    const sheet = sheetOf(source, image);
    sheets.set(name, sheet);
    images.set(name, source.resampledTo ? resample(image, source) : image);
  }
  return { sheets, images };
}

/**
 * Brings every picture of an old sheet to the size it is drawn at. Each pixel
 * takes the color of the one in its place, so there are no colors that were not
 * there before. Each picture is done on its own, so that none gets to see a bit
 * of its neighbor. Whatever a sheet is too short for stays transparent.
 */
export function resample(image: Raster, source: SheetFile): Raster {
  const { columns, rows, cell } = sheetOf(source, image);
  const old = cellsOf(source, image).cell;
  const result = createRaster(columns * cell.width, rows * cell.height);
  const from = new Uint32Array(image.data.buffer);
  const to = new Uint32Array(result.data.buffer);
  /** Which pixel of the old sheet is in the place of this one. */
  const place = (pixel: number, size: number, oldSize: number) => {
    const picture = Math.floor(pixel / size);
    const within = ((pixel % size) + 0.5) / size;
    return Math.floor((picture + within) * oldSize);
  };
  for (let y = 0; y < result.height; y++) {
    const fromY = place(y, cell.height, old.height);
    if (fromY >= image.height) break;
    for (let x = 0; x < result.width; x++) {
      const fromX = place(x, cell.width, old.width);
      to[y * result.width + x] = from[fromY * image.width + fromX]!;
    }
  }
  return result;
}
