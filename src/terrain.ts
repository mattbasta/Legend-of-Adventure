import type { Body, Point } from "./geometry.ts";
import * as rng from "./rng.ts";
import { RegionType, WorldType } from "./terrainGen/constants.ts";

import * as pairing from "./terrainGen/pairing.ts";
import { Drawing, type Area } from "./terrainGen/canvas.ts";
import { Portal } from "./terrainGen/portal.ts";
import { BUILDING_KIND } from "./terrainGen/buildings/index.ts";
import { DUNGEON_KIND } from "./terrainGen/dungeons/index.ts";
import { FIELD_KIND } from "./terrainGen/fields/index.ts";
import type { RegionAddress, RegionKind } from "./terrainGen/regionKind.ts";
import { clamp } from "./util.ts";

export const getCoordRNG = (
  x: number,
  y: number,
  instance: number | null = null,
) => {
  if (instance != null) {
    return new rng.MT(pairing.getCoordInt(pairing.getCoordInt(x, y), instance));
  } else {
    return new rng.MT(pairing.getCoordInt(x, y));
  }
};

export const getNameRNG = (name: string) =>
  new rng.MT(pairing.getNameInt(name));

const KINDS: Record<RegionType, RegionKind> = {
  [RegionType.Field]: FIELD_KIND,
  [RegionType.Dungeon]: DUNGEON_KIND,
  [RegionType.Shop]: BUILDING_KIND,
  [RegionType.House]: BUILDING_KIND,
};

const HM_BUFF_DIST = 0.00001;

export class Hitmap {
  height: number;
  width: number;

  body: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;

    this.body = new Uint8Array((((this.width * this.height) / 8) | 0) + 1);
  }

  set(x: number, y: number) {
    const linearIndex = y * this.width + x;
    const index = (linearIndex / 8) | 0;
    const offset = 1 << ((linearIndex % 8) | 0);
    this.body[index] = this.body[index]! | offset;
  }

  unset(x: number, y: number) {
    const linearIndex = y * this.width + x;
    const index = (linearIndex / 8) | 0;
    const offset = 1 << ((linearIndex % 8) | 0);
    this.body[index] = this.body[index]! & ~offset;
  }

  fillArea(x: number, y: number, width: number, height: number) {
    x = x | 0;
    y = y | 0;
    width = width | 0;
    height = height | 0;
    const ey = y + height;
    const ex = x + width;
    for (let i = y; i < ey; i++) {
      for (let j = x; j < ex; j++) {
        this.set(j, i);
      }
    }
  }
  get(x: number, y: number): boolean {
    const linearIndex = y * this.width + x;
    return Boolean(
      this.body[(linearIndex / 8) | 0]! & (1 << (linearIndex % 8)),
    );
  }

  fits(x: number, y: number, w: number, h: number) {
    if (x < 1 || y - h < 1 || x > this.width - w - 1 || y > this.height - 1) {
      return false;
    }

    // Checks the four corners of the entity's footprint. Coordinates are
    // truncated per axis before indexing, like the Go original's int() casts.
    return !(
      this.get(x | 0, (y - HM_BUFF_DIST) | 0) ||
      this.get(x | 0, (y - h + HM_BUFF_DIST) | 0) ||
      this.get((x + w - HM_BUFF_DIST) | 0, (y - HM_BUFF_DIST) | 0) ||
      this.get((x + w - HM_BUFF_DIST) | 0, (y - h + HM_BUFF_DIST) | 0)
    );
  }

  /**
   * Where a body ends up when pushed `dx` sideways and then `dy` up or down,
   * going no further than whatever is in the way: a wall, or the edge of the
   * level.
   *
   * One axis after the other, because the room there is above and below
   * depends on where the sideways push ended. Measuring both from the start
   * would let a diagonal push end up inside a corner.
   */
  push({ x, y, width, height }: Body, dx: number, dy: number): Point {
    const solid = (tileX: number, tileY: number) =>
      tileX < 0 ||
      tileY < 0 ||
      tileX >= this.width ||
      tileY >= this.height ||
      this.get(tileX, tileY);

    const startX = clamp(x, 0, this.width - width);
    const startY = clamp(y, height, this.height);

    const slide = (
      from: number,
      by: number,
      size: number,
      blocked: (tile: number) => boolean,
    ): number => {
      const to = from + by;
      // Only tiles the body is not on yet can stop it, so that something which
      // starts out touching a wall is not stuck there.
      if (by > 0) {
        const last = Math.floor(to + size - HM_BUFF_DIST);
        let tile = Math.floor(from + size - HM_BUFF_DIST) + 1;
        for (; tile <= last; tile++) {
          if (blocked(tile)) {
            return tile - size;
          }
        }
      } else {
        const last = Math.floor(to + HM_BUFF_DIST);
        let tile = Math.floor(from + HM_BUFF_DIST) - 1;
        for (; tile >= last; tile--) {
          if (blocked(tile)) {
            return tile + 1;
          }
        }
      }
      return to;
    };
    /** Whether any tile from `from` up to `from + size` is solid. */
    const anySolid = (
      from: number,
      size: number,
      isSolid: (tile: number) => boolean,
    ): boolean => {
      const last = Math.floor(from + size - HM_BUFF_DIST);
      for (let tile = Math.floor(from + HM_BUFF_DIST); tile <= last; tile++) {
        if (isSolid(tile)) {
          return true;
        }
      }
      return false;
    };

    const top = startY - height;
    const endX = slide(startX, dx, width, (tileX) =>
      anySolid(top, height, (tileY) => solid(tileX, tileY)),
    );
    // Sizes are measured from the top here, as y is the bottom of a body.
    const endTop = slide(top, dy, height, (tileY) =>
      anySolid(endX, width, (tileX) => solid(tileX, tileY)),
    );
    return { x: endX, y: endTop + height };
  }

  toArray() {
    return Array.from({ length: this.height }, (_, i) =>
      Array.from({ length: this.width }, (_, j) => (this.get(j, i) ? 1 : 0)),
    );
  }
}

export class Terrain {
  height: number;
  width: number;
  x: number;
  y: number;

  tiles: Uint16Array;
  hitmap: Hitmap;
  portals: Set<Portal>;
  /** The parts of the region that were given a name as they were drawn. */
  areas: Area[];

  constructor(region: RegionAddress) {
    const kind = KINDS[region.type];
    [this.width, this.height] = kind.size;
    this.x = region.x;
    this.y = region.y;

    this.tiles = new Uint16Array(this.width * this.height);
    // TODO: Replace this with something more sane
    this.hitmap = new Hitmap(this.width, this.height);

    const drawing = new Drawing(
      this.width,
      this.height,
      kind.tiles,
      this.tiles,
    );
    kind.draw(drawing.canvas, region);

    // Where the walls are follows from what was drawn.
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (drawing.isSolid(x, y)) {
          this.hitmap.set(x, y);
        }
      }
    }
    this.portals = new Set(drawing.portals);
    this.areas = drawing.areas;
  }

  renderDownTilemap() {
    return Array.from({ length: this.height }, (_, i) =>
      Array.from(
        { length: this.width },
        (_, j) => this.tiles[i * this.width + j]!,
      ),
    );
  }
}

export function getTileset(world: WorldType, type: RegionType) {
  if (world !== WorldType.Overworld) {
    throw new Error("not implemented");
  }
  return KINDS[type].tileset;
}
