// What each type of region says about itself, so that `Terrain` can draw one
// without knowing what is in it. docs/region-generation.md has the design.

import type { Canvas, TileTable } from "./canvas.ts";
import type { RegionType } from "./constants.ts";

/** Which region one is: what its id says, and all that a generator is told. */
export interface RegionAddress {
  type: RegionType;
  /** The id of the region this one is reached from, or the name of its world. */
  parentID: string;
  x: number;
  y: number;
  /** Which of its parent's houses or shops it is. */
  instance: number | null;
}

/** What there is to know about a type of region, and what draws one. */
export interface RegionKind {
  /** In tiles. */
  size: [width: number, height: number];
  /** The image the client draws it with. */
  tileset: string;
  /** The names of that image's tiles, and which of them can be walked on. */
  tiles: TileTable;
  /** Draws the region at this address. The canvas is the whole of it. */
  draw(canvas: Canvas, region: RegionAddress): void;
}
