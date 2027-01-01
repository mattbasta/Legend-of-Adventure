// A field: ground, and sometimes a town or the way down to a dungeon on it.
// docs/region-generation.md has the design.

import * as rng from "../../rng.ts";
import type { Terrain } from "../../terrain.ts";
import { Drawing, type Canvas } from "../canvas.ts";
import * as pairing from "../pairing.ts";
import * as perlin from "../perlin.ts";
import * as rounding from "../rounding.ts";
import { FIELD } from "../tilesets.ts";
import { FIELDS as T } from "./tiles.ts";
import { drawTown } from "./towns.ts";

/** Every field is cut from the one noise. */
const NOISE_SEED = 125;

/** Where whoever takes the stairs down is put, in the dungeon. */
const BELOW_THE_STAIRS = { x: 14, y: 14 };

/** What stands on a field. A town comes before the way down to a dungeon. */
export interface OnTheField {
  town: boolean;
  dungeonEntrance: boolean;
}

export function generateField(terrain: Terrain, what: OnTheField) {
  const drawing = new Drawing(terrain.width, terrain.height, T, terrain.tiles);
  drawField(drawing.canvas, terrain.x, terrain.y, what);
  terrain.adopt(drawing);
}

/** Draws the field at these coordinates. The canvas is the whole of it. */
export function drawField(
  canvas: Canvas,
  x: number,
  y: number,
  { town, dungeonEntrance: hasEntrance }: OnTheField,
) {
  ground(canvas, x, y);

  const r = new rng.MT(pairing.getCoordInt(x, y));
  if (town) {
    drawTown(canvas, r);
  } else if (hasEntrance) {
    const { width, height } = T.dungeonEntrance;
    const left = r.range(canvas.width - width - 1);
    const top = r.range(canvas.height - height - 1);
    dungeonEntrance(canvas.child(left, top, width, height, "dungeon entrance"));
  }
}

/**
 * The ground. The noise gives every cell a level, from dark dirt up to
 * flowers, and each tile shows the levels at its four corners.
 */
function ground(field: Canvas, x: number, y: number) {
  const { width, height } = field;
  const levels = { tiles: new Uint16Array(width * height), width, height };
  new perlin.NoiseGenerator(NOISE_SEED).fillGrid(
    x * width,
    y * height,
    levels.tiles,
    width,
    height,
  );
  // Turns the levels into tiles, where they are.
  rounding.round(levels, FIELD);

  for (let tileY = 0; tileY < height; tileY++) {
    for (let tileX = 0; tileX < width; tileX++) {
      field.set(tileX, tileY, levels.tiles[tileY * width + tileX]!);
    }
  }
}

function dungeonEntrance(lot: Canvas) {
  lot.stamp(0, 0, T.dungeonEntrance);
  lot.child(3, 4, 2, 2, "stairs").portal("dungeon:0:0", BELOW_THE_STAIRS);
}
