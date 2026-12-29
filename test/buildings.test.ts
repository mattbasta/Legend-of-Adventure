import { describe, it } from "node:test";
import * as assert from "assert";

import { Terrain } from "../src/terrain.ts";
import { drawWindows, RoomType } from "../src/terrainGen/buildings.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import { Region } from "../src/regions.ts";

// Rooms are 15 tiles square, 18 apart in both directions, and a window is a
// tile 41 with a tile 46 below it, three to a room.
const SIZE = 52;
const CELLS = [...Array(9).keys()];
const roomX = (cell: number) => (cell % 3) * 18;
const roomY = (cell: number) => Math.floor(cell / 3) * 18;
const windowTiles = (cell: number) =>
  [4, 7, 10].flatMap((x) =>
    [2, 3].map((y) => (roomY(cell) + y) * SIZE + roomX(cell) + x),
  );
const isRoofed = (filled: boolean[], cell: number) =>
  filled.some((it, other) => it && other < cell && (cell - other) % 3 === 0);
const isWindow = (tile: number) => tile === 41 || tile === 46;

describe("building windows", () => {
  it("go in every room with nothing above it, in any layout", () => {
    const choices = [undefined, RoomType.Plain, RoomType.Stairs];
    for (let n = 0; n < choices.length ** 9; n++) {
      const layout = CELLS.map(
        (cell) => choices[Math.floor(n / 3 ** cell) % 3]!,
      );
      const terrain = { width: SIZE, tiles: new Array(SIZE * SIZE).fill(0) };
      drawWindows(terrain as unknown as Terrain, layout);

      const filled = layout.map(Boolean);
      const expected = CELLS.filter(
        (cell) =>
          filled[cell] &&
          layout[cell] !== RoomType.Stairs &&
          !isRoofed(filled, cell),
      ).flatMap(windowTiles);
      const actual = [...terrain.tiles.keys()].filter((i) =>
        isWindow(terrain.tiles[i]),
      );
      assert.deepStrictEqual(
        actual,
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

        // A room's top left corner is tile 13.
        const filled = CELLS.map(
          (cell) => terrain.tiles[roomY(cell) * SIZE + roomX(cell)] === 13,
        );
        const bare: number[] = [];
        for (const cell of CELLS) {
          const count = windowTiles(cell).filter((i) =>
            isWindow(terrain.tiles[i]!),
          ).length;
          if (filled[cell] && !isRoofed(filled, cell)) {
            assert.ok(count === 0 || count === 6, `${type} ${n}, room ${cell}`);
            if (!count) {
              bare.push(cell);
            }
          } else {
            assert.strictEqual(count, 0, `${type} ${n}, room ${cell}`);
          }
        }
        // Only the stairs, which can't be told apart from the tiles.
        assert.ok(bare.length <= 1, `${type} ${n}, bare rooms ${bare}`);
      }
    }
  });
});
