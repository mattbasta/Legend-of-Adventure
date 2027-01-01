import { describe, it } from "node:test";
import * as assert from "assert";

import type { Region } from "../src/regions.ts";
import { Hitmap, Terrain } from "../src/terrain.ts";
import { RegionType } from "../src/terrainGen/constants.ts";
import { getLevelPlan, roomAt } from "../src/terrainGen/dungeons/levelPlan.ts";
import { Side } from "../src/terrainGen/plan.ts";
import {
  applyDungeon as legacyApplyDungeon,
  getDungeonLayout as legacyLayout,
  isInDungeon as legacyIsInDungeon,
} from "./support/legacyDungeons.ts";
import { isInDungeon } from "../src/terrainGen/dungeons/index.ts";

const PARENTS = [
  ...Array.from({ length: 400 }, (_, i) => `overworld,field:${i}:3`),
  // The levels below a level.
  ...Array.from(
    { length: 100 },
    (_, i) => `overworld,field:${i}:3,dungeon:0:0,dungeon:${i % 3}:1`,
  ),
];

function built(parentID: string, x: number, y: number) {
  return new Terrain({
    type: RegionType.Dungeon,
    parentID,
    x,
    y,
    isTown: () => false,
    isDungeonEntrance: () => false,
  } as unknown as Region);
}

// The old generator kept its passages in this order.
const LEGACY_SIDES = [Side.Bottom, Side.Right, Side.Top, Side.Left];

describe("dungeon rooms drawn on a canvas", () => {
  it("are planned as they were before", () => {
    for (const parentID of PARENTS) {
      const before = legacyLayout(parentID);
      const now = getLevelPlan(parentID);
      assert.deepStrictEqual(
        [now.left, now.top, now.width, now.height],
        [
          0 - before.entranceX,
          0 - before.entranceY,
          before.grid[0]!.length,
          before.grid.length,
        ],
        parentID,
      );

      let rooms = 0;
      before.grid.forEach((row, gridY) =>
        row.forEach((old, gridX) => {
          const [x, y] = [gridX - before.entranceX, gridY - before.entranceY];
          const room = roomAt(now, x, y);
          const where = `${parentID} ${x}, ${y}`;
          assert.strictEqual(room !== undefined, old.defined, where);
          if (!room) {
            assert.ok(!old.passages.some(Boolean), where);
            assert.strictEqual(old.type, "room", where);
            return;
          }
          rooms++;
          assert.strictEqual(room.type, old.type, where);
          assert.strictEqual(room.deadEnd, old.outboundPassages === 0, where);
          assert.deepStrictEqual(
            [...room.passages].sort(),
            LEGACY_SIDES.filter((_, i) => old.passages[i]).sort(),
            where,
          );
          assert.strictEqual(room.id === now.entrance, old.initial, where);
        }),
      );
      assert.strictEqual(now.rooms.length, rooms, parentID);
    }
  });

  it("are in the places they were before", () => {
    for (const parentID of PARENTS.slice(0, 50)) {
      for (let x = -8; x <= 8; x += 0.5) {
        for (let y = -8; y <= 8; y += 0.5) {
          assert.strictEqual(
            isInDungeon(parentID, x, y),
            legacyIsInDungeon(parentID, x, y),
            `${parentID} ${x}, ${y}`,
          );
        }
      }
    }
  });

  it("are the rooms they were before", () => {
    let compared = 0;
    const types: Record<string, number> = {};
    for (const parentID of PARENTS) {
      const { left, top, width, height } = getLevelPlan(parentID);
      for (let y = top; y < top + height; y++) {
        for (let x = left; x < left + width; x++) {
          const now = built(parentID, x, y);

          // The same terrain, wiped, and then drawn on the old way.
          const before = built(parentID, x, y);
          before.tiles.fill(0);
          before.hitmap = new Hitmap(before.width, before.height);
          before.portals.clear();
          legacyApplyDungeon(parentID, before);
          assert.ok(
            before.tiles.some(Boolean),
            "the old generator drew nothing",
          );

          const where = `${parentID} ${x}, ${y}`;
          assert.deepStrictEqual([...now.tiles], [...before.tiles], where);
          assert.deepStrictEqual(
            [...now.hitmap.body],
            [...before.hitmap.body],
            where,
          );
          assert.deepStrictEqual(
            [...now.portals].map((it) => ({ ...it })),
            [...before.portals].map((it) => ({ ...it })),
            where,
          );
          compared++;
          const type = roomAt(getLevelPlan(parentID), x, y)?.type ?? "sealed";
          types[type] = (types[type] ?? 0) + 1;
        }
      }
    }
    // Enough of every kind of room for the comparison to mean something.
    for (const type of [
      "room",
      "lobby",
      "treasure",
      "mob_drop",
      "stairwell",
      "boss",
      "angel",
      "sealed",
    ]) {
      assert.ok((types[type] ?? 0) >= 50, `only ${types[type]} of ${type}`);
    }
    assert.ok(compared > 5_000, `only ${compared} rooms`);
    console.log(`compared ${compared} rooms: ${JSON.stringify(types)}`);
  });
});
