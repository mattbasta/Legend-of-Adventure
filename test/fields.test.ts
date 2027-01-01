import { describe, it } from "node:test";
import * as assert from "assert";

import { Terrain } from "../src/terrain.ts";
import type { Area } from "../src/terrainGen/canvas.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import { isDungeonEntrance } from "../src/terrainGen/fields/dungeonEntrance.ts";
import { FIELDS } from "../src/terrainGen/fields/tiles.ts";
import { isTown } from "../src/terrainGen/fields/towns.ts";

const field = (x: number, y: number) =>
  new Terrain({
    type: RegionType.Field,
    parentID: "overworld",
    x,
    y,
    instance: null,
  });

/** The first so many fields, going out from where everyone starts, that pass. */
function fields(count: number, test: (x: number, y: number) => boolean) {
  const found: { x: number; y: number }[] = [];
  for (let ring = 0; found.length < count; ring++) {
    for (let y = -ring; y <= ring; y++) {
      for (let x = -ring; x <= ring; x++) {
        const onTheRing = Math.max(Math.abs(x), Math.abs(y)) === ring;
        if (onTheRing && found.length < count && test(x, y)) {
          found.push({ x, y });
        }
      }
    }
  }
  return found;
}

const PLAIN = fields(15, (x, y) => !isTown(x, y) && !isDungeonEntrance(x, y));
const TOWNS = fields(60, isTown);
const ENTRANCES = fields(
  60,
  (x, y) => isDungeonEntrance(x, y) && !isTown(x, y),
);

const contains = (outer: Area, inner: Omit<Area, "label">) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("a field", () => {
  it("has ground that can all be walked on, and nothing else", () => {
    for (const { x, y } of PLAIN) {
      const { areas, portals, hitmap, width, height } = field(x, y);
      assert.deepStrictEqual(areas, []);
      assert.strictEqual(portals.size, 0);
      for (let i = 0; i < width * height; i++) {
        assert.ok(!hitmap.get(i % width, Math.floor(i / width)));
      }
    }
  });

  it("has a town before it has the way down to a dungeon", () => {
    const both = fields(5, (x, y) => isTown(x, y) && isDungeonEntrance(x, y));
    for (const { x, y } of both) {
      const labels = field(x, y).areas.map(({ label }) => label);
      assert.ok(["plaza", "well"].includes(labels[0]!), labels[0]);
      assert.ok(!labels.includes("dungeon entrance"));
    }
  });
});

describe("which fields have what", () => {
  it("has a town where everyone starts, and a way down beside it", () => {
    assert.ok(isTown(0, 0));
    assert.ok(isDungeonEntrance(1, 0));
    assert.ok(!isTown(1, 0));
  });

  it("has a town on one field in nine and a way down on one in fourteen", () => {
    const EDGE = 126;
    let towns = 0;
    let entrances = 0;
    for (let i = 0; i < EDGE * EDGE; i++) {
      const x = (i % EDGE) - EDGE / 2;
      const y = Math.floor(i / EDGE) - EDGE / 2;
      towns += Number(isTown(x, y));
      entrances += Number(isDungeonEntrance(x, y));
    }
    // Within a tenth of what the odds say.
    const fields = EDGE * EDGE;
    assert.ok(Math.abs((towns * 9) / fields - 1) < 0.1, `${towns} towns`);
    assert.ok(
      Math.abs((entrances * 14) / fields - 1) < 0.1,
      `${entrances} ways down`,
    );
  });
});

describe("a town", () => {
  it("is built round a plaza or a well, in the middle of its field", () => {
    const centers = new Set<string>();
    for (const { x, y } of TOWNS) {
      const { areas, width, height } = field(x, y);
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
    for (const { x, y } of TOWNS) {
      const labels = field(x, y).areas.map(({ label }) => label);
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
    for (const { x, y } of TOWNS) {
      const { areas, portals } = field(x, y);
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
    for (const { x, y } of TOWNS) {
      const { areas, tiles, hitmap, width } = field(x, y);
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
    for (const { x, y } of ENTRANCES) {
      const { areas, portals, hitmap } = field(x, y);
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
