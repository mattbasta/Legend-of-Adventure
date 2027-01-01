// Every tile of `tileset_dungeons` that a generator draws, by name. Tile
// numbers are written here and nowhere else, and so is which of them can be
// walked on. docs/region-generation.md has the design.

import { block, column, ninePatch, tileTable } from "../canvas.ts";

/** Nothing: the dark that a room is cut out of. */
const DARK = 1;
/** The face of a wall, seen from the front. */
const WALL = 6;

/** How far it is from the edge of a room's region to its floor. */
const EDGE = 4;

export const DUNGEONS = tileTable({
  floor: 0,
  cracked: 5,
  wall: WALL,
  /** The paving that stairs are set in. */
  paving: 10,
  stairsDown: 11,
  stairsUp: 15,

  /** Each is two tiles tall, and there are three to choose from. */
  statues: [column(2, 7), column(3, 8), column(4, 9)],

  /** A room: dark all round a floor, with a wall along the front of it. */
  room: ninePatch({
    topLeft: block(EDGE, EDGE, DARK),
    top: block(1, EDGE, DARK),
    topRight: block(EDGE, EDGE, DARK),
    left: block(EDGE, 1, DARK),
    middle: 0,
    right: block(EDGE, 1, DARK),
    bottomLeft: block(EDGE, EDGE, DARK),
    bottom: column(WALL, DARK, DARK, DARK),
    bottomRight: block(EDGE, EDGE, DARK),
  }),

  walkable: [0, 5, 10, 11, 15],
});
