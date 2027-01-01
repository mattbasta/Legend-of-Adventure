import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";

import type { EntityRecord, LevelData } from "../src/shared/messages.ts";
import {
  paintCoordinates,
  paintScene,
  type View,
  viewAround,
} from "../src/shared/scene.ts";
import { TILE } from "../src/shared/sheets.ts";
import { EntityType } from "../src/shared/entityType.ts";
import { paint } from "../src/stills/paint.ts";
import { decodePng, encodePng } from "../src/stills/png.ts";
import type { Raster } from "../src/stills/raster.ts";
import { makeTestArt } from "./support/stillArt.ts";
import {
  DUNGEON_TILES,
  HOUSE_TILES,
  TOWN_TILES,
} from "./support/stillLevels.ts";

// What whole pictures look like, painted from the sheets in
// support/stillArt.ts. After an intentional change, regenerate them with
// UPDATE_STILLS=1 and look at each one before committing it.
const GOLDEN_DIR = path.join(import.meta.dirname, "golden", "stills");

const art = makeTestArt();

const levelFrom = (tileset: string, level: number[][]) => ({
  tileset,
  level,
  w: level[0]!.length,
  h: level.length,
});

let nextEid = 0;
const entity = (
  type: EntityType,
  x: number,
  y: number,
  rest: Partial<EntityRecord> = {},
): EntityRecord => ({
  eid: `s${nextEid++}`,
  type,
  x,
  y,
  width: 1,
  height: 1,
  ...rest,
});
const person = (x: number, y: number, rest: Partial<EntityRecord> = {}) =>
  entity(EntityType.homely, x, y, { proto: "avatar", ...rest });
const item = (x: number, y: number, column: number, row: number) =>
  entity(EntityType.item, x, y, {
    proto: "item",
    width: 0.45,
    height: 0.45,
    clip: { x: column * 24, y: row * 24, width: 22.5, height: 22.5 },
  });
const pot = (x: number, y: number, variant: number) =>
  entity(EntityType.pot, x, y, {
    image: "pots",
    clip: { x: 0, y: variant * 32, width: 32, height: 32 },
  });

interface Still {
  level: Pick<LevelData, "w" | "h" | "tileset" | "level">;
  entities?: EntityRecord[];
  view?: View;
  time?: number;
  coordinates?: boolean;
}

const town = levelFrom("tileset_default", TOWN_TILES);
const house = levelFrom("tileset_interiors", HOUSE_TILES);
const dungeon = levelFrom("tileset_dungeons", DUNGEON_TILES);

const STILLS: Record<string, Still> = {
  // Everybody in it is cut off by one edge or another.
  town: {
    level: town,
    view: viewAround({ x: 8.3, y: 5.71 }, { width: 250, height: 170 }, town),
    entities: [
      entity(EntityType.sheep, 2.6, 6, {
        proto: "animal",
        image: "sheep",
        direction: [1, 0],
      }),
      person(13.1, 7, { direction: [-1, 0] }),
      person(6, 2.6, { direction: [0, 1] }),
      person(9, 9.4, { direction: [0, -1] }),
    ],
  },
  // Smaller than the view, so there is nothing around it.
  house: {
    level: house,
    view: viewAround({ x: 3, y: 3 }, { width: 420, height: 290 }, house),
    entities: [
      entity(EntityType.chest, 2, 6.75, { proto: "chest" }),
      pot(2, 8.25, 0),
      pot(2, 9.25, 1),
      pot(3, 9.25, 2),
      item(6, 9, 0, 0),
      item(7, 9, 5, 0),
      item(8, 9, 2, 5),
      person(8.5, 10.2),
    ],
  },
  // Zombies have the larger pictures here. One walks and one shakes.
  dungeon: {
    level: dungeon,
    time: 430,
    coordinates: true,
    view: viewAround({ x: 9, y: 6 }, { width: 300, height: 200 }, dungeon),
    entities: [
      entity(EntityType.zombie, 6, 7, { proto: "avatar", image: "zombie" }),
      entity(EntityType.zombie, 10.4, 6.5, {
        proto: "avatar",
        image: "zombie",
        direction: [-1, 0],
        velocity: [-1, 0],
      }),
      entity(EntityType.deathWaker, 12, 9, {
        proto: "avatar",
        image: "zombie",
        movement: "shake",
      }),
    ],
  },
  // Not in order, and standing in front of each other's names.
  crowd: {
    level: town,
    view: { left: 0, top: 24, width: 384, height: 216 },
    time: 130,
    entities: [
      person(7, 7, { nametag: "Trader Alfred" }),
      person(6.4, 5.5, { nametag: "Little Billy", direction: [1, 0] }),
      person(7.6, 6.2, { nametag: "Susie", direction: [0, -1] }),
      entity(EntityType.sheep, 3, 8, {
        proto: "animal",
        image: "sheep",
        nametag: "Innocent Sheep",
        movement: "sheepBounce",
        direction: [1, 0],
        velocity: [1, 0],
      }),
      person(0.1, 4, { nametag: "ABCDEFGHIJKLMNOPQRSTUVWXYZ" }),
      person(12, 4, { nametag: "abcdefghijklmnopqrstuvwxyz" }),
      person(12, 6, { nametag: "0123456789" }),
      person(12.5, 8, { nametag: "Nobody's (£%)" }),
      entity(EntityType.zombie, 9.5, 8.5, {
        proto: "avatar",
        image: "zombie",
        nametag: "Tall",
      }),
    ],
  },
};

function paintStill({ level, entities = [], view, time = 0, ...rest }: Still) {
  const size = { width: level.w * TILE, height: level.h * TILE };
  const shown = view ?? { left: 0, top: 0, ...size };
  const { sheets, images } = art;
  const paints = paintScene({ level, entities, view: shown, time, sheets });
  if (rest.coordinates) {
    paints.push(...paintCoordinates(level, shown, sheets));
  }
  return paint(paints, shown, images);
}

/** Says where two pictures differ, or null if they do not. */
function describeDifference(expected: Raster, actual: Raster): string | null {
  const { width, height } = expected;
  if (width !== actual.width || height !== actual.height) {
    return `${width} x ${height} became ${actual.width} x ${actual.height}`;
  }
  const before = Buffer.from(expected.data);
  const after = Buffer.from(actual.data);
  const changed: number[] = [];
  for (let i = 0; i < width * height; i++) {
    if (before.readUInt32BE(i * 4) !== after.readUInt32BE(i * 4)) {
      changed.push(i);
    }
  }
  if (!changed.length) return null;
  const xs = changed.map((i) => i % width);
  const ys = changed.map((i) => Math.floor(i / width));
  const color = (pixels: Buffer) =>
    pixels.toString("hex", changed[0]! * 4, changed[0]! * 4 + 3);
  return (
    `${changed.length} pixels changed, from ${Math.min(...xs)}, ` +
    `${Math.min(...ys)} to ${Math.max(...xs)}, ${Math.max(...ys)}. The first, ` +
    `at ${xs[0]}, ${ys[0]}, went from #${color(before)} to #${color(after)}.`
  );
}

describe("golden stills", () => {
  for (const [name, still] of Object.entries(STILLS)) {
    it(name, () => {
      const goldenPath = path.join(GOLDEN_DIR, `${name}.png`);
      const actual = paintStill(still);

      if (process.env["UPDATE_STILLS"]) {
        fs.mkdirSync(GOLDEN_DIR, { recursive: true });
        fs.writeFileSync(goldenPath, encodePng(actual));
        return;
      }

      assert.ok(
        fs.existsSync(goldenPath),
        `Missing ${goldenPath}; run with UPDATE_STILLS=1 to create it`,
      );
      // Pixels, since the same ones can be compressed into different files.
      const expected = decodePng(fs.readFileSync(goldenPath));
      const difference = describeDifference(expected, actual);
      if (difference) {
        const actualPath = path.join(
          fs.mkdtempSync(path.join(os.tmpdir(), "still-")),
          `${name}.png`,
        );
        fs.writeFileSync(actualPath, encodePng(actual));
        assert.fail(
          `"${name}" no longer looks like ${goldenPath}. ${difference} ` +
            `It is now ${actualPath}. If that is intentional, regenerate ` +
            `with UPDATE_STILLS=1 and look at the result.`,
        );
      }
    });
  }
});
