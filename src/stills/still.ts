import type { Point } from "../geometry.ts";
import type { Region } from "../regions.ts";
import { paintCoordinates, paintScene, viewAround } from "../shared/scene.ts";
import type { Size } from "../shared/sheets.ts";
import type { Art } from "./art.ts";
import { paint } from "./paint.ts";
import type { Raster } from "./raster.ts";

export interface StillOptions {
  /** What to have in the middle, in tiles. Usually where somebody is. */
  readonly at: Point;
  /** In art pixels, of which `TILE` make a tile. */
  readonly size: Size;
  /** Decides how far along animations are. */
  readonly time?: number;
  /** Adds a grid with the coordinates of tiles, which players do not have. */
  readonly coordinates?: boolean;
}

/**
 * What a region looks like right now: the ground, everybody on it and their
 * names. Particles and the screen effects of potions only exist in the browser.
 */
export function renderStill(
  region: Region,
  art: Art,
  { at, size, time = 0, coordinates = false }: StillOptions,
): Raster {
  const level = region.describe();
  const view = viewAround(at, size, level);
  const { sheets, images } = art;
  const entities = Array.from(region.entities, (entity) => entity.snapshot());
  const paints = paintScene({ level, entities, view, time, sheets });
  if (coordinates) {
    paints.push(...paintCoordinates(level, view, sheets));
  }
  return paint(paints, size, images);
}
