import { type Sheet, TILE } from "../../src/shared/sheets.ts";
import { type Art, loadArt } from "../../src/stills/art.ts";
import { createRaster, type Raster } from "../../src/stills/raster.ts";

/**
 * Sheets that are made up for tests, so that replacing the game's art changes
 * no golden image. Every picture is different from the others in its sheet, and
 * has an up, a down, a left and a right. Only the letters are the real ones.
 */

type Rgba = [red: number, green: number, blue: number, alpha: number];

const BLACK: Rgba = [0, 0, 0, 255];
const WHITE: Rgba = [255, 255, 255, 255];
const SHADOW: Rgba = [0, 0, 0, 96];
const NOTHING: Rgba = [0, 0, 0, 0];

const colorOf = (index: number, seed: number): Rgba => [
  60 + ((index * 67 + seed * 31) % 160),
  60 + ((index * 101 + seed * 83) % 160),
  60 + ((index * 37 + seed * 59) % 160),
  255,
];

/** What is at `x`, `y` in the picture `index`. */
type Draw = (x: number, y: number, index: number) => Rgba;

function makeSheet(
  columns: number,
  rows: number,
  width: number,
  height: number,
  draw: Draw,
  clipCell?: number,
): [Sheet, Raster] {
  const image = createRaster(columns * width, rows * height);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const index = Math.floor(y / height) * columns + Math.floor(x / width);
      const color = draw(x % width, y % height, index);
      image.data.set(color, (y * image.width + x) * 4);
    }
  }
  const sheet: Sheet = {
    columns,
    rows,
    cell: { width, height },
    ...(clipCell !== undefined && { clipCell }),
  };
  return [sheet, image];
}

/** Plain, with a dark edge at the top and the left and a mark in one corner. */
const tile =
  (seed: number): Draw =>
  (x, y, index) => {
    if (x === 0 || y === 0) return BLACK;
    if (x >= TILE - 5 && y >= TILE - 5) return WHITE;
    return colorOf(index, seed);
  };

/** A body with a white nose where it is looking, and feet that take steps. */
const character =
  (seed: number, width: number, height: number): Draw =>
  (x, y, index) => {
    const row = Math.floor(index / 3);
    const pose = index % 3;
    const middleX = x - Math.floor(width / 2);
    if (y >= height - 2) return Math.abs(middleX) < 9 ? SHADOW : NOTHING;
    if (y >= height - 6) {
      const isLeftFoot = middleX >= -5 && middleX < -1 && pose !== 0;
      const isRightFoot = middleX >= 1 && middleX < 5 && pose !== 2;
      return isLeftFoot || isRightFoot ? BLACK : NOTHING;
    }
    if (Math.abs(middleX) > 7) return NOTHING;
    const isNose = [
      Math.abs(middleX) < 2 && y > 8 && y < 12,
      middleX < -4 && y > 5 && y < 9,
      middleX > 4 && y > 5 && y < 9,
      Math.abs(middleX) < 2 && y < 3,
    ][row]!;
    return isNose ? WHITE : colorOf(0, seed);
  };

/** A triangle, solid on one side and see-through on the other. */
const thing =
  (seed: number, size: number): Draw =>
  (x, y, index) => {
    if (y < Math.abs(x - size / 2) * 1.5) return NOTHING;
    const [r, g, b] = colorOf(index, seed);
    return [r, g, b, x < size / 2 ? 255 : 128];
  };

export function makeTestArt(): Art {
  const sheets = new Map<string, Sheet>();
  const images = new Map<string, Raster>();
  const add = (name: string, [sheet, image]: [Sheet, Raster]) => {
    sheets.set(name, sheet);
    images.set(name, image);
  };
  add("tileset_default", makeSheet(5, 38, TILE, TILE, tile(1)));
  add("tileset_interiors", makeSheet(5, 16, TILE, TILE, tile(2)));
  add("tileset_dungeons", makeSheet(5, 4, TILE, TILE, tile(3)));
  add("avatar", makeSheet(3, 4, 24, 24, character(4, 24, 24)));
  add("sheep", makeSheet(3, 4, 24, 24, character(5, 24, 24)));
  // Larger than a tile, as new art may be.
  add("zombie", makeSheet(3, 4, 30, 40, character(6, 30, 40)));
  add("items", makeSheet(19, 15, 12, 12, thing(7, 12), 24));
  add("chest", makeSheet(1, 1, 24, 24, thing(8, 24), 32));
  add("pots", makeSheet(1, 4, 24, 24, thing(9, 24), 32));

  const real = loadArt();
  for (const name of ["glyphs", "digits"]) {
    add(name, [real.sheets.get(name)!, real.images.get(name)!]);
  }
  return { sheets, images };
}
