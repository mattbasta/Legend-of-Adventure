import { describe, it } from "node:test";
import * as assert from "assert";

import { Region } from "../src/regions.ts";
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

describe("dungeons", () => {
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
});
