import { afterEach, describe, it } from "node:test";
import * as assert from "assert";

import { disposeAllRegions, getRegion, Region } from "../src/regions.ts";
import { Terrain } from "../src/terrain.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import {
  DungeonRoomType,
  getDungeonLayout,
} from "../src/terrainGen/dungeons.ts";

const PARENTS = Array.from({ length: 200 }, (_, i) => `overworld,field:${i}:3`);

/** Every room of a dungeon, with its region coordinates: the entrance is 0, 0. */
function roomsOf(parentID: string) {
  const { grid, entranceX, entranceY } = getDungeonLayout(parentID);
  return grid.flatMap((row, y) =>
    row.map((room, x) => ({ room, x: x - entranceX, y: y - entranceY })),
  );
}

function draw(parentID: string, x: number, y: number) {
  return new Terrain({
    type: RegionType.Dungeon,
    parentID,
    x,
    y,
    isTown: () => false,
    isDungeonEntrance: () => false,
  } as unknown as Region);
}

/**
 * Walks everywhere there is to walk from where you arrive, tile by tile and
 * from room to room. Returns a test for whether a tile of a room was stood on.
 */
function explore(parentID: string, rooms: Map<string, Terrain>) {
  const { grid, entranceX, entranceY } = getDungeonLayout(parentID);
  const { width, height } = rooms.get("0,0")!;
  // One map of all the rooms side by side, counted from the grid's top left.
  const across = grid[0]!.length * width;
  const down = grid.length * height;
  const indexOf = (roomX: number, roomY: number, x: number, y: number) =>
    ((roomY + entranceY) * height + y) * across +
    (roomX + entranceX) * width +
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
      const lobbies = roomsOf(parentID).filter(
        ({ room }) => room.type === DungeonRoomType.Lobby,
      );
      assert.deepStrictEqual(
        lobbies.map(({ x, y, room }) => ({ x, y, initial: room.initial })),
        [{ x: 0, y: 0, initial: true }],
        parentID,
      );
    }
  });

  it("have the way out in the lobby and nowhere else", () => {
    for (const parentID of PARENTS.slice(0, 40)) {
      for (const { x, y } of roomsOf(parentID)) {
        const waysOut = [...draw(parentID, x, y).portals].filter(
          ({ target }) => target === "..",
        );
        const expected = x === 0 && y === 0 ? 1 : 0;
        assert.strictEqual(waysOut.length, expected, `${parentID} ${x}, ${y}`);
      }
    }
  });

  it("use each of the ordinary room types about as often", () => {
    const types = PARENTS.flatMap(roomsOf)
      .filter(({ room }) => room.defined)
      .map(({ room }) => room.type);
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
      const rooms = roomsOf(parentID);
      const drawn = new Map(
        rooms.map(({ x, y }) => [`${x},${y}`, draw(parentID, x, y)]),
      );
      const isVisited = explore(parentID, drawn);
      for (const { room, x, y } of rooms) {
        const type = special.find((it) => it === room.type);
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
      const deadEnds = roomsOf(parentID).filter(
        ({ room }) => room.defined && room.outboundPassages === 0,
      );
      assert.ok(deadEnds.length > 0, parentID);
      assert.ok(!deadEnds.some(({ room }) => room.initial), parentID);
    }
  });

  it("have no regions beyond the edges of their grid", () => {
    const parentID = "overworld,field:1:0";
    const { grid, entranceX, entranceY } = getDungeonLayout(parentID);
    const [left, top] = [-entranceX, -entranceY];
    const right = left + grid[0]!.length - 1;
    const bottom = top + grid.length - 1;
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
