import * as fs from "fs";
import * as path from "path";
import { describe, it } from "node:test";
import * as assert from "assert";

import { Terrain } from "../src/terrain.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import type { RegionAddress } from "../src/terrainGen/regionKind.ts";

// Terrain generation is fully deterministic (seeded by region coordinates),
// which makes it a regression oracle for the modernization work: any change
// to generated tiles, hitmaps, or portals is a behavior change and must be
// reviewed. Regenerate with UPDATE_GOLDEN=1 after intentional changes.
const GOLDEN_DIR = path.resolve("test", "golden");

function generate(address: RegionAddress) {
  const terrain = new Terrain(address);
  return {
    tiles: Array.from(terrain.tiles),
    hitmap: terrain.hitmap.toArray(),
    // Capture the full portal state (serialize() omits the destination
    // coordinates, which matter for gameplay).
    portals: Array.from(terrain.portals).map((portal) => ({
      ...portal.serialize(),
      destX: portal.destX,
      destY: portal.destY,
    })),
  };
}

const field = (x: number, y: number): RegionAddress => ({
  type: RegionType.Field,
  parentID: WorldType.Overworld,
  x,
  y,
  instance: null,
});

const CASES: Record<string, RegionAddress> = {
  // (0, 0) is always a town; (1, 0) is always a dungeon entrance.
  "field-town-0-0": field(0, 0),
  "field-dungeon-entrance-1-0": field(1, 0),
  // (2, 1) is neither.
  "field-plain-2-1": field(2, 1),
  "dungeon-interior": {
    type: RegionType.Dungeon,
    parentID: `${WorldType.Overworld},${RegionType.Field}:1:0`,
    x: 0,
    y: 0,
    instance: null,
  },
  house: {
    type: RegionType.House,
    parentID: `${WorldType.Overworld},${RegionType.Field}:0:0`,
    x: 0,
    y: 0,
    instance: null,
  },
  shop: {
    type: RegionType.Shop,
    parentID: `${WorldType.Overworld},${RegionType.Field}:0:0`,
    x: 0,
    y: 0,
    instance: null,
  },
  // The three above are where their ids say without a door's number, which
  // no door in a town leads to. These are behind doors, and further down.
  "house-door-3": {
    type: RegionType.House,
    parentID: `${WorldType.Overworld},${RegionType.Field}:0:0`,
    x: 0,
    y: 0,
    instance: 3,
  },
  "shop-door-5": {
    type: RegionType.Shop,
    parentID: `${WorldType.Overworld},${RegionType.Field}:0:0`,
    x: 0,
    y: 0,
    instance: 5,
  },
  "dungeon-stairwell": {
    type: RegionType.Dungeon,
    parentID: `${WorldType.Overworld},${RegionType.Field}:1:0`,
    x: 1,
    y: -1,
    instance: null,
  },
};

type Snapshot = ReturnType<typeof generate>;

const MAX_LISTED = 10;

/** Says what differs between two snapshots, which are too long to print. */
function describeChanges(expected: Snapshot, actual: Snapshot): string {
  const width = expected.hitmap[0]!.length;
  const changes = (name: string, before: number[], after: number[]) => {
    if (before.length !== after.length) {
      return [`${name}: ${before.length} cells became ${after.length}`];
    }
    const changed = [...before.keys()].filter((i) => before[i] !== after[i]);
    if (!changed.length) {
      return [];
    }
    const lines = changed
      .slice(0, MAX_LISTED)
      .map(
        (i) =>
          `  ${i % width}, ${Math.floor(i / width)}: ${before[i]} -> ${after[i]}`,
      );
    if (changed.length > MAX_LISTED) {
      lines.push(`  and ${changed.length - MAX_LISTED} more`);
    }
    return [`${name}: ${changed.length} cells changed`, ...lines];
  };

  const lines = [
    ...changes("tiles", expected.tiles, actual.tiles),
    ...changes("hitmap", expected.hitmap.flat(), actual.hitmap.flat()),
  ];
  const portals = [expected, actual].map((snapshot) =>
    snapshot.portals.map((portal) => JSON.stringify(portal)),
  ) as [before: string[], after: string[]];
  for (const portal of portals[0].filter((it) => !portals[1].includes(it))) {
    lines.push(`portal gone: ${portal}`);
  }
  for (const portal of portals[1].filter((it) => !portals[0].includes(it))) {
    lines.push(`portal added: ${portal}`);
  }
  return lines.length
    ? lines.join("\n")
    : "The data is the same, so the file has been reformatted, or lists the " +
        "same things in another order. If git shows it as modified, restore " +
        "it with `git checkout`.";
}

describe("terrain golden masters", () => {
  for (const [name, host] of Object.entries(CASES)) {
    it(name, () => {
      const goldenPath = path.join(GOLDEN_DIR, `${name}.json`);
      const actual = JSON.stringify(generate(host));

      if (process.env["UPDATE_GOLDEN"]) {
        fs.mkdirSync(GOLDEN_DIR, { recursive: true });
        fs.writeFileSync(goldenPath, actual + "\n");
        return;
      }

      assert.ok(
        fs.existsSync(goldenPath),
        `Missing golden file ${goldenPath}; run with UPDATE_GOLDEN=1 to create it`,
      );
      const expected = fs.readFileSync(goldenPath, "utf-8").trimEnd();
      // Not assert.strictEqual, which would print both files.
      if (actual !== expected) {
        assert.fail(
          `Generated terrain for "${name}" no longer matches ${goldenPath}. ` +
            `If this change is intentional, regenerate with UPDATE_GOLDEN=1 ` +
            `and review the diff.\n` +
            describeChanges(JSON.parse(expected), JSON.parse(actual)),
        );
      }
    });
  }

  // Who and what each of them starts with: where they stand, what every
  // chest holds and what every pot hides.
  for (const [name, host] of Object.entries(CASES)) {
    it(`${name}: who is in it`, () => {
      const goldenPath = path.join(GOLDEN_DIR, `${name}.entities.json`);
      const entities = new Terrain(host).entities;
      const actual = JSON.stringify(entities, null, 1);

      if (process.env["UPDATE_GOLDEN"]) {
        fs.writeFileSync(goldenPath, actual + "\n");
        return;
      }

      assert.ok(
        fs.existsSync(goldenPath),
        `Missing golden file ${goldenPath}; run with UPDATE_GOLDEN=1 to create it`,
      );
      const expected = JSON.parse(fs.readFileSync(goldenPath, "utf-8"));
      assert.deepStrictEqual(
        entities,
        expected,
        `Who is in "${name}" no longer matches ${goldenPath}. If this ` +
          `change is intentional, regenerate with UPDATE_GOLDEN=1 and ` +
          `review the diff.`,
      );
    });
  }

  it("generation is deterministic across repeated runs", () => {
    const first = JSON.stringify(generate(field(0, 0)));
    const second = JSON.stringify(generate(field(0, 0)));
    assert.strictEqual(first, second);
  });
});
