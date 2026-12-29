import * as pairing from "./pairing.ts";
import type { Tileset } from "./tilesets.ts";
import { clamp } from "../util.ts";

/** Ground levels or tiles in rows, as `Terrain` has them. */
export interface Ground {
  tiles: Uint16Array;
  width: number;
  height: number;
}

/** The levels at the corners of a tile, in the order the tilesets use. */
type Corners = [
  topLeft: number,
  topRight: number,
  bottomLeft: number,
  bottomRight: number,
];

/**
 * Where the corners of a tile get their levels from. The level of a cell is
 * that of the bottom right corner of its tile, which is also a corner of the
 * three tiles next to it. Two tiles side by side therefore always agree on the
 * edge between them.
 *
 * The first row and column have nothing before them, and repeat themselves.
 */
function cornerCells(x: number, y: number, width: number): Corners {
  const left = Math.max(x - 1, 0);
  const above = Math.max(y - 1, 0) * width;
  const row = y * width;
  return [above + left, above + x, row + left, row + x];
}

/** The corners of the tiles that a cell is a corner of. */
function tilesAround(x: number, y: number, { width, height }: Ground) {
  const around: Corners[] = [];
  for (let tileY = y; tileY <= Math.min(y + 1, height - 1); tileY++) {
    for (let tileX = x; tileX <= Math.min(x + 1, width - 1); tileX++) {
      around.push(cornerCells(tileX, tileY, width));
    }
  }
  return around;
}

/**
 * Changes a cell here and there so that the tileset can show the ground well.
 * The noise is smooth, so there is little to do in most regions.
 *
 * First, everything has to have a tile at all. Levels without art become the
 * nearest one that has some, and cells are lowered where three levels meet in
 * one tile, or where two patches touch at a corner and there is no tile for it.
 *
 * Then the slivers go. A border between two levels is mostly drawn on one of
 * them, which leaves a few pixels of the other along the edge of the tile: its
 * rim. Ground that is one cell wide has no tile to itself. If its level is the
 * rim, there are only two of those thin edges to see, back to back, which looks
 * like a whisker and not like ground. Such cells join what surrounds them.
 */
export function settle(ground: Ground, tileset: Tileset) {
  const { tiles: levels, width, height } = ground;

  const levelsAt = (corners: Corners) =>
    corners.map((cell) => levels[cell]!) as Corners;
  const hasTile = (corners: Corners) =>
    pairing.pairTileset(...levelsAt(corners)) in tileset.tiles;

  for (let i = 0; i < levels.length; i++) {
    levels[i] = clamp(levels[i]!, tileset.lowest, tileset.highest);
  }

  const eachCell = (visit: (x: number, y: number) => boolean) => {
    let changed: boolean;
    do {
      changed = false;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          changed = visit(x, y) || changed;
        }
      }
    } while (changed);
  };

  // Ends because levels only go down, and level ground always has a tile.
  eachCell((x, y) => {
    const corners = cornerCells(x, y, width);
    if (hasTile(corners)) {
      return false;
    }
    const lowest = Math.min(...levelsAt(corners));
    const tooHigh = corners.filter((cell) => levels[cell]! > lowest + 1);
    if (tooHigh.length) {
      for (const cell of tooHigh) {
        levels[cell] = lowest + 1;
      }
    } else {
      // Two patches that touch at a corner: one of the bottom cells is high.
      const [, , bottomLeft, bottomRight] = corners;
      levels[bottomLeft] = lowest;
      levels[bottomRight] = lowest;
    }
    return true;
  });

  /**
   * Gives a cell another level. Where that makes two patches touch at a corner
   * that there is no tile for, one of the cells there goes along. Leaves all as
   * it was, and returns false, if there would still be a spot without a tile.
   */
  const join = (cell: number, other: number): boolean => {
    const level = levels[cell]!;
    const joined: number[] = [];
    const tryJoin = (cell: number): boolean => {
      const before = joined.length;
      levels[cell] = other;
      joined.push(cell);
      const x = cell % width;
      const y = Math.floor(cell / width);
      for (const corners of tilesAround(x, y, ground)) {
        const fits =
          hasTile(corners) ||
          corners.some((corner) => levels[corner] === level && tryJoin(corner));
        if (!fits) {
          for (const undone of joined.splice(before)) {
            levels[undone] = level;
          }
          return false;
        }
      }
      return true;
    };
    return tryJoin(cell);
  };

  // Ends because no two levels are each other's rim, not even in a roundabout
  // way: a cell can only change so many times.
  eachCell((x, y) => {
    const cell = y * width + x;
    const around = tilesAround(x, y, ground);
    return (tileset.rims[levels[cell]!] ?? []).some(
      (other) =>
        around.every((corners) => levelsAt(corners).includes(other)) &&
        join(cell, other),
    );
  });
}

/** Replaces ground levels with the tiles that show them. */
export function round(ground: Ground, tileset: Tileset) {
  settle(ground, tileset);

  const { tiles, width, height } = ground;
  const levels = tiles.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const corners = cornerCells(x, y, width).map(
        (cell) => levels[cell]!,
      ) as Corners;
      const tile = tileset.tiles[pairing.pairTileset(...corners)];
      if (tile === undefined) {
        // Never fall back on the level itself. As a tile, it is another one.
        throw new Error(`No tile for ground ${corners} at ${x}, ${y}`);
      }
      tiles[y * width + x] = tile;
    }
  }
}
