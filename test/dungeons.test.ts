import { afterEach, describe, it } from "node:test";
import * as assert from "assert";

import { disposeAllRegions, getRegion } from "../src/regions.ts";
import { Terrain } from "../src/terrain.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import {
  check,
  DungeonRoomType,
  getLevelPlan,
  planLevel,
  roomAt,
  type LevelPlan,
} from "../src/terrainGen/dungeons/levelPlan.ts";
import { DUNGEONS } from "../src/terrainGen/dungeons/tiles.ts";
import { OPPOSITE, Side } from "../src/terrainGen/plan.ts";
import * as rng from "../src/rng.ts";

const PARENTS = Array.from({ length: 200 }, (_, i) => `overworld,field:${i}:3`);

/**
 * Every place of a dungeon's level, with its region coordinates: the entrance
 * is 0, 0. Not every place has a room, but every one is a region.
 */
function placesOf(parentID: string) {
  const plan = getLevelPlan(parentID);
  return Array.from({ length: plan.width * plan.height }, (_, i) => {
    const x = plan.left + (i % plan.width);
    const y = plan.top + Math.floor(i / plan.width);
    return { room: roomAt(plan, x, y), x, y };
  });
}

function draw(parentID: string, x: number, y: number) {
  return new Terrain({
    type: RegionType.Dungeon,
    parentID,
    x,
    y,
    instance: null,
  });
}

/**
 * Walks everywhere there is to walk from where you arrive, tile by tile and
 * from room to room. Returns a test for whether a tile of a room was stood on.
 */
function explore(parentID: string, rooms: Map<string, Terrain>) {
  const plan = getLevelPlan(parentID);
  const { width, height } = rooms.get("0,0")!;
  // One map of all the rooms side by side, counted from the level's top left.
  const across = plan.width * width;
  const down = plan.height * height;
  const indexOf = (roomX: number, roomY: number, x: number, y: number) =>
    ((roomY - plan.top) * height + y) * across +
    (roomX - plan.left) * width +
    x;

  const open = new Uint8Array(across * down);
  for (const { x: roomX, y: roomY, hitmap } of rooms.values()) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        open[indexOf(roomX, roomY, x, y)] = hitmap.get(x, y) ? 0 : 1;
      }
    }
  }

  const visited = new Uint8Array(across * down);
  const visit = (tile: number) => {
    if (open[tile] && !visited[tile]) {
      visited[tile] = 1;
      toVisit.push(tile);
    }
  };
  const toVisit: number[] = [];
  // Arrivals are put at 14, 14, which is the bottom of a body one tile tall.
  visit(indexOf(0, 0, 14, 13));
  while (toVisit.length) {
    const tile = toVisit.pop()!;
    if (tile % across > 0) {
      visit(tile - 1);
    }
    if (tile % across < across - 1) {
      visit(tile + 1);
    }
    visit(tile - across);
    visit(tile + across);
  }
  return (roomX: number, roomY: number, x: number, y: number) =>
    visited[indexOf(roomX, roomY, x, y)] === 1;
}

describe("dungeons", () => {
  afterEach(disposeAllRegions);

  it("have one lobby, which is the room you arrive in", () => {
    for (const parentID of PARENTS) {
      const plan = getLevelPlan(parentID);
      const lobbies = plan.rooms.filter(
        ({ type }) => type === DungeonRoomType.Lobby,
      );
      assert.deepStrictEqual(
        lobbies.map(({ id, x, y }) => ({ id, x, y })),
        [{ id: plan.entrance, x: 0, y: 0 }],
        parentID,
      );
    }
  });

  it("have the way out in the lobby and nowhere else", () => {
    for (const parentID of PARENTS.slice(0, 40)) {
      for (const { x, y } of placesOf(parentID)) {
        const waysOut = [...draw(parentID, x, y).portals].filter(
          ({ target }) => target === "..",
        );
        const expected = x === 0 && y === 0 ? 1 : 0;
        assert.strictEqual(waysOut.length, expected, `${parentID} ${x}, ${y}`);
      }
    }
  });

  it("use each of the ordinary room types about as often", () => {
    const types = PARENTS.flatMap(
      (parentID) => getLevelPlan(parentID).rooms,
    ).map(({ type }) => type);
    const ordinary = [
      DungeonRoomType.Room,
      DungeonRoomType.Treasure,
      DungeonRoomType.MobDrop,
    ];
    const total = types.filter((it) => ordinary.some((o) => o === it)).length;
    for (const type of ordinary) {
      const share = types.filter((it) => it === type).length / total;
      assert.ok(share > 0.28 && share < 0.39, `${type}: ${share}`);
    }
  });

  it("have every special room within walking distance of the lobby", () => {
    const special = [
      DungeonRoomType.Stairwell,
      DungeonRoomType.Boss,
      DungeonRoomType.Angel,
    ];
    const total = Object.fromEntries(special.map((type) => [type, 0]));
    const cutOff = Object.fromEntries(special.map((type) => [type, 0]));
    for (let i = 0; i < 3_000; i++) {
      const parentID = `overworld,field:${i}:3`;
      const drawn = new Map(
        placesOf(parentID).map(({ x, y }) => [
          `${x},${y}`,
          draw(parentID, x, y),
        ]),
      );
      const isVisited = explore(parentID, drawn);
      for (const { type: roomType, x, y } of getLevelPlan(parentID).rooms) {
        const type = special.find((it) => it === roomType);
        if (!type) {
          continue;
        }
        total[type]!++;
        // The middle of the room is never walled off, and neither should the
        // stairs be.
        const goals = [{ x: 14, y: 13 }, ...drawn.get(`${x},${y}`)!.portals];
        if (!goals.every((goal) => isVisited(x, y, goal.x, goal.y))) {
          cutOff[type]!++;
        }
      }
    }
    for (const type of special) {
      assert.ok(total[type]! > 500, `only ${total[type]} of ${type}`);
    }
    assert.deepStrictEqual(
      cutOff,
      { stairwell: 0, boss: 0, angel: 0 },
      `cut off: ${JSON.stringify(cutOff)} of ${JSON.stringify(total)}`,
    );
  });

  it("always have a dead end for the stairs to go in", () => {
    for (let i = 0; i < 3_000; i++) {
      const parentID = `overworld,field:${i}:3`;
      const plan = getLevelPlan(parentID);
      const deadEnds = plan.rooms.filter((room) => room.deadEnd);
      assert.ok(deadEnds.length > 0, parentID);
      assert.ok(!deadEnds.some(({ id }) => id === plan.entrance), parentID);
    }
  });

  it("have no regions beyond the edges of their grid", () => {
    const parentID = "overworld,field:1:0";
    const { left, top, width, height } = getLevelPlan(parentID);
    const right = left + width - 1;
    const bottom = top + height - 1;
    const find = (x: number, y: number) =>
      getRegion(parentID, RegionType.Dungeon, x, y);

    for (const [x, y] of [
      [left, top],
      [right, bottom],
    ] as const) {
      assert.ok(find(x, y), `${x}, ${y}`);
    }
    for (const [x, y] of [
      [-9, 0],
      [left - 1, 0],
      [right + 1, 0],
      [0, top - 1],
      [0, bottom + 1],
      [0.5, 0],
    ] as const) {
      // Twice: a region that failed to generate used to stay in the cache.
      assert.strictEqual(find(x, y), null, `${x}, ${y}`);
      assert.strictEqual(find(x, y), null, `${x}, ${y} again`);
    }
  });
});

const planOf = (seed: number) => planLevel(new rng.MT(seed));

describe("the plan of a dungeon's level", () => {
  it("has nothing wrong with it", () => {
    for (let seed = 0; seed < 10_000; seed++) {
      assert.deepStrictEqual(check(planOf(seed)), [], `plan ${seed}`);
    }
  });

  it("is the same for the same dice, and is plain data", () => {
    for (let seed = 0; seed < 200; seed++) {
      const plan = planOf(seed);
      assert.deepStrictEqual(planOf(seed), plan);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(plan)), plan);
    }
  });

  it("gives a room a passage wherever a link says it has one", () => {
    for (let seed = 0; seed < 500; seed++) {
      const plan = planOf(seed);
      const passages = new Map(plan.rooms.map(({ id }) => [id, [] as Side[]]));
      for (const { from, to, side } of plan.links) {
        passages.get(from)!.push(side);
        passages.get(to)!.push(OPPOSITE[side]);
      }
      for (const room of plan.rooms) {
        assert.deepStrictEqual(
          [...room.passages].sort(),
          passages.get(room.id)!.sort(),
          `plan ${seed} ${room.id}`,
        );
        // A dead end is a room that only its own way in leads to.
        assert.strictEqual(
          room.deadEnd,
          !plan.links.some(({ from }) => from === room.id),
          `plan ${seed} ${room.id}`,
        );
      }
    }
  });

  it("leaves some places in the level without a room", () => {
    const plans = Array.from({ length: 500 }, (_, seed) => planOf(seed));
    const full = plans.filter(
      (plan) => plan.rooms.length === plan.width * plan.height,
    );
    assert.ok(full.length > 0 && full.length < plans.length, `${full.length}`);
  });

  it("has many shapes", () => {
    const shapes = new Set(
      Array.from({ length: 300 }, (_, seed) =>
        JSON.stringify(planOf(seed).links),
      ),
    );
    assert.ok(shapes.size > 250, `only ${shapes.size} shapes`);
  });
});

describe("checking the plan of a level", () => {
  /** Three rooms in a row, the lobby in the middle. */
  const plan = (): LevelPlan => ({
    left: -1,
    top: 0,
    width: 3,
    height: 1,
    rooms: [
      {
        id: "room:-1,0",
        x: -1,
        y: 0,
        type: DungeonRoomType.Stairwell,
        passages: [Side.Right],
        deadEnd: true,
      },
      {
        id: "room:0,0",
        x: 0,
        y: 0,
        type: DungeonRoomType.Lobby,
        passages: [Side.Left, Side.Right],
        deadEnd: false,
      },
      {
        id: "room:1,0",
        x: 1,
        y: 0,
        type: DungeonRoomType.Boss,
        passages: [Side.Left],
        deadEnd: true,
      },
    ],
    links: [
      { from: "room:0,0", to: "room:-1,0", side: Side.Left },
      { from: "room:0,0", to: "room:1,0", side: Side.Right },
    ],
    entrance: "room:0,0",
  });

  it("passes a good one", () => {
    assert.deepStrictEqual(check(plan()), []);
  });

  it("finds the stairs that cannot be walked to", () => {
    const broken = plan();
    broken.links.shift();
    assert.deepStrictEqual(check(broken), [
      "room:-1,0 cannot be walked to from the entrance",
    ]);
  });

  it("finds a second way out, and none", () => {
    const two = plan();
    two.rooms[2]!.type = DungeonRoomType.Lobby;
    assert.deepStrictEqual(check(two), [
      "the way out is in room:0,0 and room:1,0, which is not the room you " +
        "arrive in and no other",
    ]);

    const none = plan();
    none.rooms[1]!.type = DungeonRoomType.Room;
    assert.deepStrictEqual(check(none), [
      "the way out is in no room, which is not the room you arrive in and " +
        "no other",
    ]);
  });

  it("finds rooms that are joined but are not side by side", () => {
    const broken = plan();
    broken.links[1]!.side = Side.Top;
    assert.deepStrictEqual(check(broken), [
      "room:1,0 is not on the top of room:0,0, but is joined to it",
    ]);
  });

  it("finds a room outside the level, and a level with no dead end", () => {
    const outside = plan();
    outside.width = 2;
    assert.deepStrictEqual(check(outside), ["room:1,0 is outside the level"]);

    const noDeadEnd = plan();
    for (const room of noDeadEnd.rooms) {
      room.deadEnd = false;
    }
    assert.deepStrictEqual(check(noDeadEnd), [
      "no room is a dead end, and the stairs go in one",
    ]);
  });
});

describe("a dungeon room", () => {
  const parentID = "overworld,field:1:0";

  it("says where its floor, its passages and its stairs are", () => {
    const plan = getLevelPlan(parentID);
    for (const room of plan.rooms) {
      const { areas, portals } = draw(parentID, room.x, room.y);
      const labelled = (label: string) =>
        areas.filter((area) => area.label === label);

      assert.deepStrictEqual(labelled("floor"), [
        { label: "floor", x: 4, y: 4, width: 20, height: 20 },
      ]);
      assert.deepStrictEqual(
        areas
          .map(({ label }) => label)
          .filter((label) => label.startsWith("passage:"))
          .sort(),
        room.passages.map((side) => `passage:${side}`).sort(),
        room.id,
      );

      const stairs = {
        [DungeonRoomType.Lobby]: "way out",
        [DungeonRoomType.Stairwell]: "way down",
      }[room.type as string];
      assert.strictEqual(portals.size, stairs ? 1 : 0, room.id);
      for (const portal of portals) {
        const [paved] = labelled(stairs!);
        assert.ok(paved, room.id);
        assert.ok(
          portal.x >= paved.x &&
            portal.y >= paved.y &&
            portal.x + portal.width <= paved.x + paved.width &&
            portal.y + portal.height <= paved.y + paved.height,
          room.id,
        );
      }
    }
  });

  it("takes you up or down from where its stairs are drawn", () => {
    let stairwells = 0;
    for (const parentID of PARENTS) {
      for (const { id, type, x, y } of getLevelPlan(parentID).rooms) {
        const { portals, tiles, width } = draw(parentID, x, y);
        for (const portal of portals) {
          const stairs =
            portal.target === ".." ? DUNGEONS.stairsUp : DUNGEONS.stairsDown;
          const at = tiles.indexOf(stairs);
          assert.ok(at >= 0, id);
          // They are in its bottom right corner.
          assert.deepStrictEqual(
            { x: portal.x + portal.width - 1, y: portal.y + portal.height - 1 },
            { x: at % width, y: Math.floor(at / width) },
            `${type} ${id} of ${parentID}`,
          );
        }
        stairwells += type === DungeonRoomType.Stairwell ? 1 : 0;
      }
    }
    assert.ok(stairwells > 30, `only ${stairwells} stairwells`);
  });

  it("does not take you back down when you come up into it", () => {
    // Whoever went down by the stairs comes out below them. Whoever was
    // teleported down has only the way out's own word for where to go.
    const stairwell = getLevelPlan(parentID).rooms.find(
      ({ type }) => type === DungeonRoomType.Stairwell,
    )!;
    const { x, y } = stairwell;
    const above = draw(parentID, x, y);
    const below = draw(`${parentID},dungeon:${x}:${y}`, 0, 0);
    const [down] = above.portals;
    const [up] = below.portals;
    assert.strictEqual(up!.target, "..");
    const arrival = { x: up!.destX, y: up!.destY, width: 1, height: 1 };
    assert.ok(above.hitmap.fits(arrival.x, arrival.y, 1, 1));
    assert.ok(!down!.collidingWithEntity(arrival));
  });

  it("is sealed where no passage was dug to it", () => {
    const sealed = PARENTS.flatMap((parent) =>
      placesOf(parent)
        .filter(({ room }) => !room)
        .map((place) => ({ parent, ...place })),
    ).slice(0, 20);
    assert.strictEqual(sealed.length, 20);
    for (const { parent, x, y } of sealed) {
      const { areas, portals, hitmap, width, height } = draw(parent, x, y);
      assert.deepStrictEqual(
        areas.map(({ label }) => label),
        ["floor"],
      );
      assert.strictEqual(portals.size, 0);
      // Nothing to walk on touches the edge of the region.
      for (let i = 0; i < width; i++) {
        assert.ok(hitmap.get(i, 0) && hitmap.get(i, height - 1));
        assert.ok(hitmap.get(0, i) && hitmap.get(width - 1, i));
      }
    }
  });
});
