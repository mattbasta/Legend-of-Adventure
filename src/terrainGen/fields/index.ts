// A field: ground, and sometimes a town or the way down to a dungeon on it.
// docs/region-generation.md has the design.

import * as rng from "../../rng.ts";
import type { Canvas } from "../canvas.ts";
import * as pairing from "../pairing.ts";
import * as perlin from "../perlin.ts";
import type { RegionAddress, RegionKind } from "../regionKind.ts";
import * as rounding from "../rounding.ts";
import { FIELD } from "../tilesets.ts";
import { FIELDS as T } from "./tiles.ts";
import { drawDungeonEntrance, isDungeonEntrance } from "./dungeonEntrance.ts";
import { drawTown, isTown } from "./towns.ts";

/** Every field is cut from the one noise. */
const NOISE_SEED = 125;

export const FIELD_KIND: RegionKind = {
  size: [100, 100],
  tileset: "tileset_default",
  tiles: T,
  draw: drawField,
};

/**
 * Draws the field at this address: the ground, and then a town or the way
 * down to a dungeon where there is one. A field that would have both has the
 * town.
 */
export function drawField(canvas: Canvas, { x, y }: RegionAddress) {
  ground(canvas, x, y);

  const r = new rng.MT(pairing.getCoordInt(x, y));
  if (isTown(x, y)) {
    drawTown(canvas, r);
  } else if (isDungeonEntrance(x, y)) {
    drawDungeonEntrance(canvas, r);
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
