import type { Body, Point } from "./geometry.ts";
import type { Region } from "./regions.ts";
import * as rng from "./rng.ts";
import { RegionType, WorldType } from "./terrainGen/constants.ts";

import * as pairing from "./terrainGen/pairing.ts";
import * as perlin from "./terrainGen/perlin.ts";
import * as rounding from "./terrainGen/rounding.ts";
import type { Area, Drawing } from "./terrainGen/canvas.ts";
import { Portal } from "./terrainGen/portal.ts";
import { FIELD } from "./terrainGen/tilesets.ts";
import { generateBuildings } from "./terrainGen/buildings/index.ts";
import { generateTown } from "./terrainGen/towns.ts";
import { getFeatureTiles } from "./terrainGen/featureTiles.ts";
import { applyDungeon } from "./terrainGen/dungeons.ts";
import { logger } from "./logger.ts";
import { clamp } from "./util.ts";

export const DUNGEON_MIN_SIZE = 3;
export const DUNGEON_MAX_SIZE = 7;
export const DUNGEON_STAIRS_DOWN_ODDS = 7; // out of 10
export const DUNGEON_BOSS_ODDS = 3; // out of 10
export const DUNGEON_ANGEL_ODDS = 3; // out of 10

export const DUNGEON_STATUE_ODDS = 6; // out of 10

export const getCoordOption = (x: number, y: number, odds: number) =>
  pairing.getCoordInt(x, y) % odds === 0;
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
export const getNameChance = (name: string, odds: number) =>
  pairing.getNameInt(name) % odds === 0;

export const chance = (rng: rng.RNG) => rng.uniform() < 0.5;

const regionSizes: Record<RegionType, [number, number]> = {
  [RegionType.Field]: [100, 100],
  [RegionType.Dungeon]: [28, 28],
  [RegionType.Shop]: [52, 52],
  [RegionType.House]: [52, 52],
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
  clearArea(x: number, y: number, width: number, height: number) {
    x = x | 0;
    y = y | 0;
    width = width | 0;
    height = height | 0;
    const ey = y + height;
    const ex = x + width;
    for (let i = y; i < ey; i++) {
      for (let j = x; j < ex; j++) {
        this.unset(j, i);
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

  apply(hitmap: Hitmap, x: number, y: number) {
    for (let i = 0; i < this.height; i++) {
      for (let j = 0; j < this.width; j++) {
        if (this.get(j, i)) {
          hitmap.set(x + j, i + y);
        } else {
          hitmap.unset(x + j, i + y);
        }
      }
    }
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
  portals: Set<Portal> = new Set();
  /** The parts of the region that were given a name as they were drawn. */
  areas: Area[] = [];

  constructor(region: Region) {
    [this.width, this.height] = regionSizes[region.type];
    this.x = region.x;
    this.y = region.y;

    this.tiles = new Uint16Array(this.width * this.height);
    // TODO: Replace this with something more sane
    this.hitmap = new Hitmap(this.width, this.height);

    this.portals = new Set();

    if (region.type === RegionType.Field) {
      const ng = new perlin.NoiseGenerator(125);
      ng.fillGrid(
        this.x * this.width,
        this.y * this.height,
        this.tiles,
        this.width,
        this.height,
      );

      rounding.round(this, FIELD);
    }

    if (region.isTown()) {
      generateTown(this);
    } else if (region.isDungeonEntrance()) {
      logger.debug({ x: this.x, y: this.y }, "applying dungeon entrance");
      const r = new rng.MT(pairing.getCoordInt(this.x, this.y));
      const tiles = getFeatureTiles("dungeon_portal");
      tiles.apply(
        this,
        r.range(this.width - tiles.width - 1),
        r.range(this.height - tiles.height - 1),
      );
    } else if (region.type === RegionType.Dungeon) {
      applyDungeon(region.parentID, this);
    } else if (
      region.type === RegionType.House ||
      region.type === RegionType.Shop
    ) {
      generateBuildings(this, region.type, region.parentID, region.instance);
    }
  }

  /**
   * Takes on what was drawn on a canvas over these tiles: where the walls
   * are, which follows from the tiles, and what was declared along the way.
   */
  adopt(drawing: Drawing) {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (drawing.isSolid(x, y)) {
          this.hitmap.set(x, y);
        } else {
          this.hitmap.unset(x, y);
        }
      }
    }
    for (const portal of drawing.portals) {
      this.portals.add(portal);
    }
    this.areas.push(...drawing.areas);
  }

  renderDownTilemap() {
    return Array.from({ length: this.height }, (_, i) =>
      Array.from(
        { length: this.width },
        (_, j) => this.tiles[i * this.width + j]!,
      ),
    );
  }

  fillArea(
    x: number,
    y: number,
    width: number,
    height: number,
    material: number,
  ) {
    x = x | 0;
    y = y | 0;
    width = width | 0;
    height = height | 0;
    for (let i = y; i < y + height; i++) {
      for (let j = x; j < x + width; j++) {
        this.tiles[i * this.width + j] = material;
      }
    }
  }
}

export function getTileset(world: WorldType, type: RegionType) {
  if (world !== WorldType.Overworld) {
    throw new Error("not implemented");
  }

  switch (type) {
    case RegionType.Shop:
    case RegionType.House:
      return "tileset_interiors";
    case RegionType.Dungeon:
      return "tileset_dungeons";
    case RegionType.Field:
      return "tileset_default";
  }
}
