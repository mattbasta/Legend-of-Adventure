import { describe, it } from "node:test";
import * as assert from "assert";

import type { Region } from "../src/regions.ts";
import { MT } from "../src/rng.ts";
import { Terrain } from "../src/terrain.ts";
import type { Area } from "../src/terrainGen/canvas.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import {
  check,
  floorPlanOf,
  GRID,
  type Layout,
  planFloor,
  RoomType,
  Side,
} from "../src/terrainGen/buildings/floorPlan.ts";

const INSTANCES = [...Array(12).keys()];
const TOWNS = ["0:0", "3:0", "0:3", "-3:5", "12:-7"];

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

/** The rooms of a building, which were named as they were drawn. */
const roomsOf = ({ areas }: Terrain): Area[] =>
  areas.filter(({ label }) => label.startsWith("room:"));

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
        const plans = new Set(
          buildings.map((it) =>
            roomsOf(it)
              .map(({ label }) => label)
              .join(" "),
          ),
        );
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
        const rooms = roomsOf(terrain);
        assert.ok(rooms.length > 0);
        for (const room of rooms) {
          // The middle of the room, five tiles from its front wall: clear of
          // the walls, and of anything that stands against them.
          const x = room.x + Math.floor(room.width / 2);
          const y = room.y + room.height - 5;
          assert.ok(
            walkable.has(`${x},${y}`),
            `no way to ${room.label} of building ${i}`,
          );
        }
      }
    });
  });
}

describe("the plan of a floor", () => {
  const plans = [RegionType.Shop, RegionType.House].flatMap((type) =>
    Array.from({ length: 5000 }, (_, seed) => planFloor(type, new MT(seed))),
  );

  it("has nothing wrong with it, for ten thousand of them", () => {
    for (const [seed, plan] of plans.entries()) {
      assert.deepStrictEqual(check(plan), [], `plan ${seed}`);
    }
  });

  it("is the same for the same dice", () => {
    for (const type of [RegionType.Shop, RegionType.House]) {
      assert.deepStrictEqual(
        planFloor(type, new MT(7)),
        planFloor(type, new MT(7)),
      );
    }
  });

  it("is plain data", () => {
    for (const plan of plans.slice(0, 50)) {
      assert.deepStrictEqual(JSON.parse(JSON.stringify(plan)), plan);
    }
  });

  it("gives each room a door for every hallway that reaches it", () => {
    const opposite = {
      across: [Side.Right, Side.Left],
      down: [Side.Bottom, Side.Top],
    };
    for (const plan of plans) {
      const doors = new Map(plan.rooms.map(({ id }) => [id, [] as Side[]]));
      for (const { from, to, direction } of plan.links) {
        doors.get(from)!.push(opposite[direction][0]!);
        doors.get(to)!.push(opposite[direction][1]!);
      }
      for (const room of plan.rooms) {
        assert.deepStrictEqual(
          room.doors.toSorted(),
          doors.get(room.id)!.toSorted(),
        );
        assert.ok(room.column >= 0 && room.column < GRID);
        assert.ok(room.row >= 0 && room.row < GRID);
      }
      assert.ok(plan.rooms.some(({ id }) => id === plan.entrance));
    }
  });

  it("comes in many shapes", () => {
    const shapes = new Set(
      plans.map(({ rooms }) => rooms.map(({ id, type }) => id + type).join()),
    );
    assert.ok(shapes.size > 100, `${shapes.size} shapes`);
  });
});

describe("checking a floor plan", () => {
  /** A layout with a plain room in each of these places. */
  const layoutOfRooms = (
    ...places: [column: number, row: number][]
  ): Layout => {
    const layout: Layout = [];
    for (const [column, row] of places) {
      layout[row * GRID + column] = RoomType.Plain;
    }
    return layout;
  };

  it("finds the room that nothing leads to", () => {
    // What the rules for laying out rooms once allowed: a room in the back
    // corner with none beside it and none in front of it.
    const plan = floorPlanOf(
      layoutOfRooms([1, 2], [0, 2], [0, 1], [0, 0], [2, 0]),
      RegionType.House,
    );
    assert.deepStrictEqual(check(plan), [
      "room:2,0 cannot be walked to from the entrance",
    ]);
  });

  it("finds nothing wrong once that room is joined on", () => {
    const plan = floorPlanOf(
      layoutOfRooms([1, 2], [0, 2], [0, 1], [0, 0], [1, 0], [2, 0]),
      RegionType.House,
    );
    assert.deepStrictEqual(check(plan), []);
  });

  it("does not take the room behind a shop's counter as joined to it", () => {
    const layout = layoutOfRooms([1, 1]);
    layout[2 * GRID + 1] = RoomType.Lobby;
    assert.deepStrictEqual(check(floorPlanOf(layout, RegionType.Shop)), [
      "room:1,1 cannot be walked to from the entrance",
    ]);
    assert.deepStrictEqual(check(floorPlanOf(layout, RegionType.House)), []);
  });

  it("finds a floor with no way in", () => {
    const plan = floorPlanOf(layoutOfRooms([0, 0], [1, 0]), RegionType.House);
    assert.deepStrictEqual(check(plan), [
      "the entrance, room:1,2, is not a room of the plan",
      "room:0,0 cannot be walked to from the entrance",
      "room:1,0 cannot be walked to from the entrance",
    ]);
  });

  it("finds a hallway that leads nowhere", () => {
    const plan = floorPlanOf(layoutOfRooms([1, 2]), RegionType.House);
    plan.links.push({ from: "room:1,2", to: "room:2,2", direction: "across" });
    assert.deepStrictEqual(check(plan), [
      "a way between rooms leads to room:2,2, which is not a room",
    ]);
  });
});
