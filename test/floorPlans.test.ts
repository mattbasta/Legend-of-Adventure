import { describe, it } from "node:test";
import * as assert from "assert";

import type { Region } from "../src/regions.ts";
import { Terrain } from "../src/terrain.ts";
import { RegionType } from "../src/terrainGen/constants.ts";

const INSTANCES = [...Array(12).keys()];
const TOWNS = ["0:0", "3:0", "0:3", "-3:5", "12:-7"];

const GRID = 3;
const ROOM_SIZE = 15;
const ROOM_PITCH = 18; // a room and the hallway after it
const WALL_HEIGHT = 5;

function build(
  type: RegionType,
  town: string,
  instance: number | null,
): Terrain {
  return new Terrain({
    type,
    parentID: `overworld,field:${town}`,
    x: 0,
    y: 0,
    instance,
    isTown: () => false,
    isDungeonEntrance: () => false,
  } as unknown as Region);
}

const layoutOf = ({ tiles, hitmap }: Terrain) =>
  JSON.stringify([[...tiles], hitmap.toArray()]);

/** The grid positions of the rooms, which are blank where there is none. */
function roomsOf({ tiles, width }: Terrain): [col: number, row: number][] {
  const rooms: [col: number, row: number][] = [];
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      if (tiles[row * ROOM_PITCH * width + col * ROOM_PITCH]) {
        rooms.push([col, row]);
      }
    }
  }
  return rooms;
}

/** Every tile that can be walked to from another, as `x,y`. */
function walkableFrom(
  { hitmap, width, height }: Terrain,
  startX: number,
  startY: number,
): Set<string> {
  const seen = new Set<string>();
  const queue: [x: number, y: number][] = [[startX, startY]];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [x, y] = next;
    const inside = x >= 0 && y >= 0 && x < width && y < height;
    if (!inside || seen.has(`${x},${y}`) || hitmap.get(x, y)) {
      continue;
    }
    seen.add(`${x},${y}`);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return seen;
}

for (const type of [RegionType.Shop, RegionType.House]) {
  describe(`${type} floor plans`, () => {
    it("differ between the instances of a town", () => {
      for (const town of TOWNS) {
        const buildings = INSTANCES.map((i) => build(type, town, i));
        assert.strictEqual(
          new Set(buildings.map(layoutOf)).size,
          INSTANCES.length,
          `two are the same in ${town}`,
        );
        // Not only in where the pots are, but in which rooms there are.
        const plans = new Set(buildings.map((it) => roomsOf(it).join(" ")));
        assert.ok(plans.size >= 3, `${plans.size} plans in ${town}`);
      }
    });

    it("differ between towns", () => {
      for (const instance of INSTANCES) {
        const layouts = TOWNS.map((it) => layoutOf(build(type, it, instance)));
        assert.strictEqual(new Set(layouts).size, TOWNS.length);
      }
    });

    it("are always the same for the same instance", () => {
      for (const instance of [null, ...INSTANCES]) {
        assert.strictEqual(
          layoutOf(build(type, "0:0", instance)),
          layoutOf(build(type, "0:0", instance)),
        );
      }
    });

    it("lead from the entrance to every room, and out again", () => {
      for (let i = 0; i < 1000; i++) {
        const terrain = build(type, `${i % 20}:${Math.floor(i / 20)}`, i % 12);

        const [exit, ...others] = terrain.portals;
        assert.deepStrictEqual(others, []);
        assert.deepStrictEqual(exit!.serialize(), {
          x: 24,
          y: 49,
          width: 3,
          height: 1,
          target: "..",
        });

        // Where the doors in a town put you.
        const walkable = walkableFrom(terrain, 25, 47);
        for (let x = exit!.x; x < exit!.x + exit!.width; x++) {
          assert.ok(walkable.has(`${x},${exit!.y}`), `no way out of ${i}`);
        }
        for (const [col, row] of roomsOf(terrain)) {
          // Clear of the walls, and of anything that stands against them.
          const x = col * ROOM_PITCH + Math.floor(ROOM_SIZE / 2);
          const y = row * ROOM_PITCH + ROOM_SIZE - WALL_HEIGHT;
          assert.ok(
            walkable.has(`${x},${y}`),
            `no way to room ${col},${row} of building ${i}`,
          );
        }
      }
    });
  });
}
