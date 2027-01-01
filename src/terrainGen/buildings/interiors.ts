// Every tile of `tileset_interiors` that a generator draws, by name. Tile
// numbers for the inside of a house or a shop belong here and nowhere else:
// when the art changes, this file is the whole of the change.
//
// A tile's number is its place in the image, which is five tiles wide.

import { column, ninePatch, rows, tileTable } from "../canvas.ts";

export const INTERIORS = tileTable({
  floor: 1,
  /** Where a chest stands. The chest is an entity, and the tile is a wall. */
  chest: 58,
  /** Where a pot stands: floor, with its shadow. */
  pot: 59,
  /** A closed crate and an open one. */
  crates: [56, 57],
  /** Bins of a shop's wares. */
  bins: [75, 76, 77, 78],

  /** In front of the door to the street. */
  mat: rows([42, 43, 44]),
  // prettier-ignore
  carpet: ninePatch([
    42, 43, 44,
    47, 48, 49,
    52, 53, 54,
  ]),
  /** A room's walls and its floor. The top edge is the wall at the back. */
  room: ninePatch({
    topLeft: column(13, 16, 16, 16, 16),
    top: rows(
      [14, 14, 14],
      [20, 21, 22],
      [25, 26, 27],
      [30, 31, 32],
      [35, 36, 37],
    ),
    topRight: column(12, 15, 15, 15, 15),
    left: 16,
    middle: 1,
    right: 15,
    bottomLeft: 8,
    bottom: 9,
    bottomRight: 7,
  }),
  /** Goes on a back wall. */
  window: column(41, 46),
  /** A shop's counter. Whoever serves stands in the middle of it. */
  counter: rows(
    [60, 61, 64, 62, 63],
    [65, 66, 66, 67, 68],
    [70, 71, 71, 72, 73],
  ),
  /**
   * The way between two rooms side by side. Its first and last columns take
   * the place of the rooms' walls. Its back wall carries on from the wall of
   * the room on the left, which is why it starts on that wall's third tile.
   */
  hallAcross: rows(
    [10, 14, 14, 14, 11],
    [22, 20, 21, 22, 20],
    [27, 25, 26, 27, 25],
    [32, 30, 31, 32, 30],
    [37, 35, 36, 37, 35],
    [1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1],
    [5, 9, 9, 9, 6],
  ),
  /**
   * The way between a room and the one below it. Its first and last rows take
   * the place of the rooms' walls.
   */
  hallDown: rows(
    [6, 1, 1, 1, 5],
    [16, 1, 1, 1, 15],
    [16, 1, 1, 1, 15],
    [16, 1, 1, 1, 15],
    [11, 1, 1, 1, 10],
  ),

  walkable: [1, 42, 43, 44, 47, 48, 49, 52, 53, 54, 59, 61, 62, 64, 66, 67],
});
