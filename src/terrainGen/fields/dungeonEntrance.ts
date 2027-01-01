// The way down to a dungeon: which fields have one, and what it looks like.

import type * as rng from "../../rng.ts";
import type { Canvas } from "../canvas.ts";
import * as pairing from "../pairing.ts";
import { FIELDS as T } from "./tiles.ts";

/** One field in this many has a way down. */
const DUNGEON_ODDS = 14;

/** Where whoever takes the stairs down is put, in the dungeon. */
const BELOW_THE_STAIRS = { x: 14, y: 14 };

/**
 * Whether the field at these coordinates has a way down to a dungeon. The
 * field beside where everyone starts always has. A field with a town has none
 * to show for it, as the town is drawn and this is not.
 */
export const isDungeonEntrance = (x: number, y: number) =>
  (x === 1 && y === 0) || pairing.getCoordInt(x, y) % DUNGEON_ODDS === 0;

/** Puts the way down somewhere on a field. */
export function drawDungeonEntrance(field: Canvas, r: rng.RNG) {
  const { width, height } = T.dungeonEntrance;
  const left = r.range(field.width - width - 1);
  const top = r.range(field.height - height - 1);

  const lot = field.child(left, top, width, height, "dungeon entrance");
  lot.stamp(0, 0, T.dungeonEntrance);
  lot.child(3, 4, 2, 2, "stairs").portal("dungeon:0:0", BELOW_THE_STAIRS);
}
