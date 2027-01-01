import { describe, it } from "node:test";
import * as assert from "assert";

import { MT } from "../src/rng.ts";
import { Terrain } from "../src/terrain.ts";
import { drawFloor, ROOM_PITCH } from "../src/terrainGen/buildings/index.ts";
import { type Area, Drawing } from "../src/terrainGen/canvas.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import {
  floorPlanOf,
  GRID,
  RoomType,
} from "../src/terrainGen/buildings/floorPlan.ts";
import { INTERIORS } from "../src/terrainGen/buildings/interiors.ts";
import { Region } from "../src/regions.ts";

const SIZE = 52;
const CELLS = [...Array(GRID * GRID).keys()];

const isRoom = ({ label }: Area) => label.startsWith("room:");
const isWindow = (tile: number) => INTERIORS.window.tiles.includes(tile);
/** Where a room's windows go: three of them, two tiles tall, on its back wall. */
const windowTiles = (room: Area) =>
  [4, 7, 10].flatMap((x) =>
    [2, 3].map((y) => (room.y + y) * SIZE + room.x + x),
  );
/** Whether there is a room further back in the building than this one. */
const isRoofed = (room: Area, rooms: Area[]) =>
  rooms.some((other) => other.x === room.x && other.y < room.y);
const windowsOf = (tiles: Uint16Array) =>
  [...tiles.keys()].filter((i) => isWindow(tiles[i]!));

describe("building windows", () => {
  it("go in every room with nothing above it, in any layout", () => {
    const choices = [undefined, RoomType.Plain, RoomType.Stairs];
    for (let n = 0; n < choices.length ** CELLS.length; n++) {
      const layout = CELLS.map(
        (cell) => choices[Math.floor(n / 3 ** cell) % 3]!,
      );
      const drawing = new Drawing(SIZE, SIZE, INTERIORS);
      drawFloor(
        drawing.canvas,
        floorPlanOf(layout, RegionType.House),
        new MT(n),
      );

      const rooms = drawing.areas.filter(isRoom);
      assert.strictEqual(rooms.length, layout.filter(Boolean).length);
      const expected = rooms
        .filter((room) => {
          const [column, row] = [room.x, room.y].map((it) => it / ROOM_PITCH);
          return (
            layout[row! * GRID + column!] !== RoomType.Stairs &&
            !isRoofed(room, rooms)
          );
        })
        .flatMap(windowTiles);
      assert.deepStrictEqual(
        windowsOf(drawing.tiles),
        expected.sort((a, b) => a - b),
        `layout ${layout.map((it) => it ?? "-").join(" ")}`,
      );
    }
  });

  it("are still there in finished buildings", () => {
    for (const type of [RegionType.House, RegionType.Shop]) {
      for (let n = 0; n < 200; n++) {
        const terrain = new Terrain({
          type,
          parentID: `${WorldType.Overworld},${RegionType.Field}:${n}:0`,
          x: n,
          y: 0,
          isTown: () => false,
          isDungeonEntrance: () => false,
        } as unknown as Region);

        const rooms = terrain.areas.filter(isRoom);
        const bare: string[] = [];
        let inRooms = 0;
        for (const room of rooms) {
          const count = windowTiles(room).filter((i) =>
            isWindow(terrain.tiles[i]!),
          ).length;
          inRooms += count;
          if (isRoofed(room, rooms)) {
            assert.strictEqual(count, 0, `${type} ${n}, ${room.label}`);
          } else {
            assert.ok(
              count === 0 || count === 6,
              `${type} ${n}, ${room.label}`,
            );
            if (!count) {
              bare.push(room.label);
            }
          }
        }
        assert.strictEqual(windowsOf(terrain.tiles).length, inRooms);
        // Only the stairs, which can't be told apart from what was drawn.
        assert.ok(bare.length <= 1, `${type} ${n}, bare rooms ${bare}`);
      }
    }
  });
});
