import { describe, it } from "node:test";
import * as assert from "assert";

import type { Region } from "../src/regions.ts";
import { Hitmap, Terrain } from "../src/terrain.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import { generateBuildings as legacyGenerateBuildings } from "./support/legacyBuildings.ts";

const INSTANCES = [null, ...Array(12).keys()];
const TOWNS = Array.from(
  { length: 300 },
  (_, i) => `overworld,field:${(i % 20) - 10}:${Math.floor(i / 20) - 7}`,
);

function built(type: RegionType, parentID: string, instance: number | null) {
  return new Terrain({
    type,
    parentID,
    x: 0,
    y: 0,
    instance,
    isTown: () => false,
    isDungeonEntrance: () => false,
  } as unknown as Region);
}

describe("houses and shops drawn on a canvas", () => {
  for (const type of [RegionType.House, RegionType.Shop]) {
    it(`are the ${type}s they were before`, () => {
      let compared = 0;
      for (const town of TOWNS) {
        for (const instance of INSTANCES) {
          const now = built(type, town, instance);

          // The same terrain, wiped, and then drawn on the old way.
          const before = built(type, town, instance);
          before.tiles.fill(0);
          before.hitmap = new Hitmap(before.width, before.height);
          before.portals.clear();
          legacyGenerateBuildings(before, type, town, instance);
          assert.ok(
            before.tiles.some(Boolean),
            "the old generator drew nothing",
          );

          const where = `${type} ${instance} of ${town}`;
          assert.deepStrictEqual([...now.tiles], [...before.tiles], where);
          assert.deepStrictEqual(
            [...now.hitmap.body],
            [...before.hitmap.body],
            where,
          );
          assert.deepStrictEqual(
            [...now.portals].map((it) => ({ ...it })),
            [...before.portals].map((it) => ({ ...it })),
            where,
          );
          compared++;
        }
      }
      assert.strictEqual(compared, TOWNS.length * INSTANCES.length);
    });
  }
});
