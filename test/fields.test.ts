import { describe, it } from "node:test";
import * as assert from "assert";

import type { Region } from "../src/regions.ts";
import { Terrain } from "../src/terrain.ts";
import type { Area } from "../src/terrainGen/canvas.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import { FIELDS } from "../src/terrainGen/fields/tiles.ts";

type What = "plain" | "town" | "entrance";

function field(x: number, y: number, what: What) {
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

const PLACES = Array.from({ length: 60 }, (_, i) => ({
  x: (i % 10) - 5,
  y: Math.floor(i / 10) - 3,
}));

const contains = (outer: Area, inner: Omit<Area, "label">) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("a field", () => {
  it("has ground that can all be walked on, and nothing else", () => {
    for (const { x, y } of PLACES.slice(0, 15)) {
      const { areas, portals, hitmap, width, height } = field(x, y, "plain");
      assert.deepStrictEqual(areas, []);
      assert.strictEqual(portals.size, 0);
      for (let i = 0; i < width * height; i++) {
        assert.ok(!hitmap.get(i % width, Math.floor(i / width)));
      }
    }
  });

  it("has a town before it has the way down to a dungeon", () => {
    const both = new Terrain({
      type: RegionType.Field,
      parentID: "overworld",
      x: 2,
      y: 2,
      instance: null,
      isTown: () => true,
      isDungeonEntrance: () => true,
    } as unknown as Region);
    assert.deepStrictEqual([...both.tiles], [...field(2, 2, "town").tiles]);
  });
});

describe("a town", () => {
  it("is built round a plaza or a well, in the middle of its field", () => {
    const centers = new Set<string>();
    for (const { x, y } of PLACES) {
      const { areas, width, height } = field(x, y, "town");
      const [first] = areas;
      assert.ok(first && ["plaza", "well"].includes(first.label), first?.label);
      centers.add(first.label);
      // Off the middle by no more than the half tile that cannot be split.
      assert.ok(Math.abs(first.x + first.width / 2 - width / 2) <= 1);
      assert.ok(Math.abs(first.y + first.height / 2 - height / 2) <= 1);
      assert.strictEqual(
        areas.filter(({ label }) => label === first.label).length,
        1,
      );
    }
    assert.deepStrictEqual([...centers].sort(), ["plaza", "well"]);
  });

  it("has one of each building but houses and shops", () => {
    for (const { x, y } of PLACES) {
      const labels = field(x, y, "town").areas.map(({ label }) => label);
      for (const once of ["plaza", "well", "clock", "graveyard"]) {
        assert.ok(labels.filter((it) => it === once).length <= 1, once);
      }
      const lots = labels.filter((it) => it !== "door").length;
      // Nine to fifteen round the middle, and up to three more: each side of
      // the ring that is being built when the town is full gets one yet.
      assert.ok(lots >= 10 && lots <= 19, `${lots} lots`);
    }
  });

  it("numbers its doors as they are built, and each leads inside", () => {
    for (const { x, y } of PLACES) {
      const { areas, portals } = field(x, y, "town");
      const homes = areas.filter(({ label }) =>
        ["house", "shop"].includes(label),
      );
      const doors = areas.filter(({ label }) => label === "door");
      assert.strictEqual(doors.length, homes.length);
      assert.strictEqual(portals.size, homes.length);

      [...portals].forEach((portal, i) => {
        const home = homes[i]!;
        assert.strictEqual(portal.target, `${home.label}:0:0:${i}`);
        assert.ok(contains(home, portal), `door ${i}`);
        const { x, y, width, height } = portal;
        assert.deepStrictEqual(
          doors[i],
          { label: "door", x, y, width, height },
          `door ${i}`,
        );
      });
    }
  });

  it("has a row of headstones that nobody can walk between", () => {
    let graveyards = 0;
    for (const { x, y } of PLACES) {
      const { areas, tiles, hitmap, width } = field(x, y, "town");
      const yard = areas.find(({ label }) => label === "graveyard");
      // A road may have been laid over part of it since.
      const untouched =
        yard &&
        FIELDS.graveyard.tiles.every(
          (tile, i) =>
            tiles[
              (yard.y + Math.floor(i / yard.width)) * width +
                yard.x +
                (i % yard.width)
            ] === tile,
        );
      if (!yard || !untouched) {
        continue;
      }
      graveyards++;
      for (let column = 6; column <= 10; column++) {
        assert.ok(hitmap.get(yard.x + column, yard.y + 3));
        assert.ok(hitmap.get(yard.x + column, yard.y + 4));
      }
      // The grass beside the row is open.
      assert.ok(!hitmap.get(yard.x + 11, yard.y + 3));
    }
    assert.ok(graveyards > 10, `only ${graveyards} graveyards`);
  });
});

describe("the way down to a dungeon", () => {
  it("is somewhere on its field, with stairs that lead down", () => {
    const places = new Set<string>();
    for (const { x, y } of PLACES) {
      const { areas, portals, hitmap } = field(x, y, "entrance");
      assert.deepStrictEqual(
        areas.map(({ label }) => label),
        ["dungeon entrance", "stairs"],
      );
      const [entrance, stairs] = areas as [Area, Area];
      assert.ok(contains(entrance, stairs));
      places.add(`${entrance.x},${entrance.y}`);

      assert.deepStrictEqual(
        [...portals].map((portal) => portal.serialize()),
        [
          {
            x: stairs.x,
            y: stairs.y,
            width: 2,
            height: 2,
            target: "dungeon:0:0",
          },
        ],
      );
      // The stairs can be walked onto.
      assert.ok(!hitmap.get(stairs.x, stairs.y + 1));
    }
    assert.ok(places.size > 50, `only ${places.size} places`);
  });
});
