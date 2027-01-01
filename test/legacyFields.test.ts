import { describe, it } from "node:test";
import * as assert from "assert";

import type { Region } from "../src/regions.ts";
import * as rng from "../src/rng.ts";
import { Hitmap, Terrain } from "../src/terrain.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import * as pairing from "../src/terrainGen/pairing.ts";
import * as perlin from "../src/terrainGen/perlin.ts";
import * as rounding from "../src/terrainGen/rounding.ts";
import { FIELD } from "../src/terrainGen/tilesets.ts";
import { getFeatureTiles } from "./support/legacyFeatureTiles.ts";
import { generateTown as legacyGenerateTown } from "./support/legacyTowns.ts";

type What = "plain" | "town" | "entrance";

function built(x: number, y: number, what: What) {
  return new Terrain({
    type: RegionType.Field,
    parentID: "overworld",
    x,
    y,
    instance: null,
    isTown: () => what === "town",
    isDungeonEntrance: () => what === "entrance",
  } as unknown as Region);
}

/** What the constructor of `Terrain` did for a field, as it was. */
function legacyField(terrain: Terrain, what: What) {
  const ng = new perlin.NoiseGenerator(125);
  ng.fillGrid(
    terrain.x * terrain.width,
    terrain.y * terrain.height,
    terrain.tiles,
    terrain.width,
    terrain.height,
  );
  rounding.round(terrain, FIELD);

  if (what === "town") {
    legacyGenerateTown(terrain);
  } else if (what === "entrance") {
    const r = new rng.MT(pairing.getCoordInt(terrain.x, terrain.y));
    const tiles = getFeatureTiles("dungeon_portal");
    tiles.apply(
      terrain,
      r.range(terrain.width - tiles.width - 1),
      r.range(terrain.height - tiles.height - 1),
    );
  }
}

function compare(x: number, y: number, what: What) {
  const now = built(x, y, what);

  // The same terrain, wiped, and then drawn on the old way.
  const before = built(x, y, what);
  before.tiles.fill(0);
  before.hitmap = new Hitmap(before.width, before.height);
  before.portals.clear();
  legacyField(before, what);

  const where = `${what} at ${x}, ${y}`;
  assert.deepStrictEqual([...now.tiles], [...before.tiles], where);
  assert.deepStrictEqual([...now.hitmap.body], [...before.hitmap.body], where);
  assert.deepStrictEqual(
    [...now.portals].map((it) => ({ ...it })),
    [...before.portals].map((it) => ({ ...it })),
    where,
  );
  return now;
}

const SMALL = process.env["LEGACY_SMALL"] === "1";
const across = (columns: number, rows: number) =>
  Array.from({ length: SMALL ? 150 : columns * rows }, (_, i) => ({
    x: (i % columns) - Math.floor(columns / 2),
    y: Math.floor(i / columns) - Math.floor(rows / 2),
  }));

describe("fields drawn on a canvas", () => {
  it("have the ground they had before", () => {
    for (const { x, y } of across(20, 15)) {
      compare(x, y, "plain");
    }
  });

  it("have the towns they had before", () => {
    let doors = 0;
    let wallsUnderRoad = 0;
    const places = across(60, 50);
    for (const { x, y } of places) {
      const town = compare(x, y, "town");
      doors += town.portals.size;
      // The old quirk has to be in what is compared: a road that is a wall.
      for (let i = 0; i < town.tiles.length; i++) {
        const tile = town.tiles[i]!;
        if (
          tile >= 75 &&
          tile <= 87 &&
          town.hitmap.get(i % 100, (i / 100) | 0)
        ) {
          wallsUnderRoad++;
        }
      }
    }
    assert.ok(doors > places.length * 3, `only ${doors} doors`);
    assert.ok(
      SMALL || wallsUnderRoad > 500,
      `only ${wallsUnderRoad} walls under road`,
    );
    console.log(
      `compared ${places.length} towns: ${doors} doors, ` +
        `${wallsUnderRoad} cells of road that are walls`,
    );
  });

  it("have the ways down to dungeons they had before", () => {
    for (const { x, y } of across(50, 40)) {
      const field = compare(x, y, "entrance");
      assert.strictEqual(field.portals.size, 1);
    }
  });
});
