import { describe, it } from "node:test";
import * as assert from "assert";

import {
  block,
  column,
  Drawing,
  ninePatch,
  rows,
  type Canvas,
} from "../src/terrainGen/canvas.ts";
import * as rng from "../src/rng.ts";
import { EntityType } from "../src/types.ts";

// Tiles 1 and 2 can be walked on, and nothing else.
const TABLE = { walkable: [1, 2] };

/** The tiles of a drawing as rows of text, a character to a tile. */
const picture = ({ tiles, width }: Drawing) =>
  Array.from({ length: tiles.length / width }, (_, y) =>
    [...tiles.subarray(y * width, (y + 1) * width)]
      .map((tile) => tile.toString(36))
      .join(""),
  );

function drawn(width: number, height: number, draw: (c: Canvas) => void) {
  const drawing = new Drawing(width, height, TABLE);
  draw(drawing.canvas);
  return drawing;
}

describe("a canvas", () => {
  it("draws in its own coordinates, wherever it is", () => {
    const drawing = drawn(6, 4, (canvas) => {
      const child = canvas.child(2, 1, 3, 2);
      assert.deepStrictEqual([child.width, child.height], [3, 2]);
      child.set(0, 0, 7);
      child.child(1, 1, 2, 1).fill(8);
    });
    assert.deepStrictEqual(picture(drawing), [
      "000000",
      "007000",
      "000880",
      "000000",
    ]);
  });

  it("counts a negative position from the far edge", () => {
    const drawing = drawn(5, 3, (canvas) => {
      canvas.set(-1, -1, 7);
      canvas.child(1, -2, 3, 1).fill(8);
      canvas.stamp(-2, 0, rows([5, 6]));
      assert.strictEqual(canvas.get(-1, -1), 7);
    });
    assert.deepStrictEqual(picture(drawing), ["00056", "08880", "00007"]);
  });

  it("moves its edges in, all together or one by one", () => {
    const drawing = drawn(6, 5, (canvas) => {
      canvas.inset(1).fill(1);
      canvas.inset({ top: 3, left: 4 }).fill(2);
    });
    assert.deepStrictEqual(picture(drawing), [
      "000000",
      "011110",
      "011110",
      "011122",
      "000022",
    ]);
  });

  it("cannot be drawn outside of", () => {
    const drawing = drawn(4, 4, (canvas) => {
      const child = canvas.child(1, 1, 2, 2);
      for (const outside of [
        () => child.set(2, 0, 1),
        () => child.set(0, 2, 1),
        () => child.set(-3, 0, 1),
        () => child.get(0, -3),
        () => child.set(0.5, 0, 1),
        () => child.stamp(1, 0, rows([1, 1])),
        () => child.stamp(0, 1, column(1, 1)),
        () => child.isFree(2, 2),
      ]) {
        assert.throws(outside, RangeError);
      }
    });
    assert.deepStrictEqual(picture(drawing), ["0000", "0000", "0000", "0000"]);
  });

  it("has no children that stick out of it", () => {
    drawn(4, 4, (canvas) => {
      const child = canvas.child(1, 1, 2, 2);
      assert.throws(() => child.child(1, 0, 2, 1), RangeError);
      assert.throws(() => child.child(0, 0, 1, 3), RangeError);
      assert.throws(() => child.child(0, 0, -1, 1), RangeError);
      assert.throws(() => child.inset(2).child(0, 0, 1, 1), RangeError);
      assert.throws(() => child.inset({ left: 3 }), RangeError);
      // A child may be the whole of its parent, or nothing at all.
      assert.strictEqual(child.child(0, 0, 2, 2).width, 2);
      assert.strictEqual(child.inset(1).width, 0);
    });
  });

  it("stamps a piece", () => {
    const drawing = drawn(4, 3, (canvas) => {
      canvas.stamp(1, 0, rows([5, 6], [7, 8]));
      canvas.stamp(0, 0, column(1, 2, 3));
    });
    assert.deepStrictEqual(picture(drawing), ["1560", "2780", "3000"]);
  });

  it("stamps a block of one tile", () => {
    assert.deepStrictEqual(block(3, 2, 7), rows([7, 7, 7], [7, 7, 7]));
    const drawing = drawn(4, 3, (canvas) => canvas.stamp(1, 1, block(2, 2, 5)));
    assert.deepStrictEqual(picture(drawing), ["0000", "0550", "0550"]);
  });

  it("fills itself with a nine patch, and returns the middle", () => {
    const drawing = drawn(6, 5, (canvas) => {
      // prettier-ignore
      const middle = canvas.child(1, 0, 5, 5).fillNinePatch(ninePatch([
        1, 2, 3,
        4, 5, 6,
        7, 8, 9,
      ]));
      assert.deepStrictEqual([middle.width, middle.height], [3, 3]);
      middle.set(0, 0, 10);
    });
    assert.deepStrictEqual(picture(drawing), [
      "012223",
      "04a556",
      "045556",
      "045556",
      "078889",
    ]);
  });

  it("repeats the big parts of a nine patch from its own corner", () => {
    const patch = ninePatch({
      topLeft: column(1, 1),
      top: rows([2, 3, 4], [5, 6, 7]),
      topRight: column(1, 1),
      left: column(8, 9),
      middle: rows([10, 11]),
      right: 12,
      bottomLeft: 13,
      bottom: 14,
      bottomRight: 15,
    });
    const drawing = drawn(8, 6, (canvas) => {
      const middle = canvas.fillNinePatch(patch);
      assert.deepStrictEqual([middle.width, middle.height], [6, 3]);
    });
    assert.deepStrictEqual(picture(drawing), [
      // The top edge is on its second tile beside the corner, because the
      // corner stands where its first would be.
      "13423421",
      "16756751",
      // The left edge and the middle count from the canvas's corner as well.
      "8bababac",
      "9bababac",
      "8bababac",
      "deeeeeef",
    ]);
  });

  it("will not take a nine patch whose parts do not fit each other", () => {
    assert.throws(() =>
      ninePatch({
        topLeft: column(1, 1),
        top: 2,
        topRight: 3,
        left: 4,
        middle: 5,
        right: 6,
        bottomLeft: 7,
        bottom: 8,
        bottomRight: 9,
      }),
    );
    assert.throws(() => ninePatch([1, 2, 3]));
    assert.throws(() => rows([1, 2], [3]));
    drawn(3, 3, (canvas) => {
      const patch = ninePatch([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      assert.throws(() => canvas.child(0, 0, 1, 3).fillNinePatch(patch));
      // Corners alone are enough.
      assert.strictEqual(
        canvas.child(0, 0, 2, 2).fillNinePatch(patch).width,
        0,
      );
    });
  });

  it("says which cells something could be put on", () => {
    drawn(4, 3, (canvas) => {
      canvas.child(0, 1, 4, 2).fill(1);
      canvas.set(1, 1, 2);
      canvas.set(2, 1, 9);
      canvas.child(3, 1, 1, 2).reserve();

      const floor = canvas.child(0, 1, 4, 2);
      assert.deepStrictEqual(floor.freeCells(), [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 },
      ]);
      assert.strictEqual(floor.isFree(2, 0), false, "a wall");
      assert.strictEqual(floor.isFree(3, 0), false, "reserved");
      assert.strictEqual(canvas.isFree(0, 0), false, "never drawn on");
    });
  });

  it("keeps the ways out that were declared on it", () => {
    const drawing = drawn(8, 8, (canvas) => {
      const room = canvas.child(2, 3, 5, 5);
      room.child(1, -1, 3, 1).portal("..");
      room.child(0, 0, 1, 1).portal("dungeon:0:0", { x: 14, y: 14 });
    });
    assert.deepStrictEqual(
      drawing.portals.map((portal) => ({ ...portal })),
      [
        { x: 3, y: 7, width: 3, height: 1, target: "..", destX: 0, destY: 0 },
        {
          x: 2,
          y: 3,
          width: 1,
          height: 1,
          target: "dungeon:0:0",
          destX: 14,
          destY: 14,
        },
      ],
    );
  });

  it("keeps the children that were given a name", () => {
    const drawing = drawn(8, 8, (canvas) => {
      const room = canvas.child(2, 3, 5, 5, "room");
      room.child(0, 0, 5, 1);
      room.inset(1, "floor").inset({ top: 1 }, "rug");
    });
    assert.deepStrictEqual(drawing.areas, [
      { label: "room", x: 2, y: 3, width: 5, height: 5 },
      { label: "floor", x: 3, y: 4, width: 3, height: 3 },
      { label: "rug", x: 3, y: 5, width: 3, height: 2 },
    ]);
  });
});

describe("who is on a canvas", () => {
  it("is kept in the region's coordinates, with what they hold", () => {
    const { entities } = drawn(10, 10, (canvas) => {
      const room = canvas.child(2, 3, 6, 6);
      room.addEntity(EntityType.sheep, 1.5, 2.25);
      room
        .child(1, 1, 2, 2)
        .addEntity(EntityType.chest, 0, 0.75, { holds: ["f1", "p2"] });
      room.addEntity(EntityType.pot, 5, 6, {
        variant: 2,
        hides: { ambush: EntityType.soldier },
      });
    });
    assert.deepStrictEqual(entities, [
      { type: EntityType.sheep, x: 3.5, y: 5.25 },
      { type: EntityType.chest, x: 3, y: 4.75, holds: ["f1", "p2"] },
      {
        type: EntityType.pot,
        x: 7,
        y: 9,
        variant: 2,
        hides: { ambush: EntityType.soldier },
      },
    ]);
  });

  it("cannot be put off the canvas", () => {
    drawn(10, 10, (canvas) => {
      const room = canvas.child(2, 2, 4, 4);
      room.addEntity(EntityType.sheep, 0, 0);
      room.addEntity(EntityType.sheep, 4, 4);
      for (const [x, y] of [
        [-0.5, 1],
        [1, -0.5],
        [4.5, 1],
        [1, 4.5],
        [NaN, 1],
      ] as const) {
        assert.throws(() => room.addEntity(EntityType.sheep, x, y), RangeError);
      }
    });
  });

  it("says whether a body fits: on the canvas, and out of the walls", () => {
    drawn(6, 6, (canvas) => {
      canvas.fill(1);
      canvas.set(3, 2, 9);
      // The bottom of a body is its y, so one at 1 is in the top row.
      assert.ok(canvas.fits(0, 1));
      assert.ok(canvas.fits(5, 6));
      assert.ok(!canvas.fits(0, 0.5), "sticks out of the top");
      assert.ok(!canvas.fits(5.5, 3), "sticks out of the right");
      assert.ok(!canvas.fits(-0.1, 3));
      assert.ok(!canvas.fits(2, 6.1));

      assert.ok(!canvas.fits(3, 3), "in the wall");
      assert.ok(!canvas.fits(2.5, 3.5), "a corner in the wall");
      assert.ok(canvas.fits(2, 3), "right beside the wall");
      assert.ok(canvas.fits(3, 4), "right below the wall");
      assert.ok(canvas.fits(2.5, 3.5, { width: 0.5, height: 0.5 }));

      const room = canvas.child(1, 1, 3, 3);
      assert.ok(room.fits(0, 1));
      assert.ok(!room.fits(2, 2), "the wall, in the room's coordinates");
      assert.ok(!room.fits(2.5, 3), "sticks out of the room");
    });
  });

  it("puts a creature somewhere that it fits", () => {
    const r = new rng.MT(7);
    const { entities } = drawn(12, 12, (canvas) => {
      canvas.fill(1);
      canvas.child(4, 0, 2, 12).fill(9);
      const room = canvas.child(6, 2, 5, 5);
      room.set(2, 2, 9);
      for (let i = 0; i < 200; i++) {
        const { x, y } = room.addEntityAnywhere(EntityType.zombie, r);
        assert.ok(room.fits(x, y), `${x}, ${y}`);
      }
    });
    assert.strictEqual(entities.length, 200);
    for (const { type, x, y } of entities) {
      assert.strictEqual(type, EntityType.zombie);
      assert.ok(x >= 6 && x <= 10 && y >= 3 && y <= 7, `${x}, ${y}`);
    }
    // All over the room, and as likely along its edges as in the middle.
    const cells = new Set(
      entities.map(({ x, y }) => `${Math.floor(x)},${Math.floor(y - 0.5)}`),
    );
    assert.ok(cells.size >= 14, `${cells.size} cells`);
    const along = {
      top: entities.filter(({ y }) => y < 4).length,
      bottom: entities.filter(({ y }) => y > 6).length,
      left: entities.filter(({ x }) => x < 7).length,
      right: entities.filter(({ x }) => x > 9).length,
    };
    for (const [edge, count] of Object.entries(along)) {
      assert.ok(count > 40, `${count} along the ${edge}`);
    }
  });

  it("gives up where there is no room for one", () => {
    drawn(6, 6, (canvas) => {
      canvas.fill(9);
      assert.throws(
        () => canvas.addEntityAnywhere(EntityType.zombie, new rng.MT(1)),
        /nowhere/,
      );
    });
  });
});

describe("a drawing", () => {
  it("has a wall wherever the tile is not one to walk on", () => {
    const drawing = drawn(3, 2, (canvas) => {
      canvas.child(0, 0, 3, 1).fill(1);
      canvas.set(1, 0, 9);
      canvas.set(2, 1, 2);
    });
    const solid = [0, 1].map((y) =>
      [0, 1, 2].map((x) => drawing.isSolid(x, y)),
    );
    assert.deepStrictEqual(solid, [
      [false, true, false],
      [true, true, false],
    ]);
  });

  it("has a wall where a canvas was blocked, whatever is drawn there", () => {
    const solid = (drawing: Drawing) =>
      [0, 1, 2].map((x) => drawing.isSolid(x, 0));
    const drawing = drawn(3, 1, (canvas) => {
      canvas.fill(1);
      const middle = canvas.child(1, 0, 1, 1);
      assert.strictEqual(middle.isSolid(0, 0), false);
      middle.block();
      assert.strictEqual(middle.isSolid(0, 0), true);
      assert.strictEqual(canvas.isFree(1, 0), false);
      // Drawing over it does not open it again.
      canvas.fill(2);
    });
    assert.deepStrictEqual(solid(drawing), [false, true, false]);

    drawing.canvas.child(0, 0, 2, 1).unblock();
    assert.deepStrictEqual(solid(drawing), [false, false, false]);
    // Unblocking leaves a wall that is a wall by its tile.
    drawing.canvas.set(0, 0, 9);
    drawing.canvas.unblock();
    assert.deepStrictEqual(solid(drawing), [true, false, false]);
  });

  it("can be made over tiles that are already there", () => {
    const tiles = new Uint16Array(6);
    const drawing = new Drawing(3, 2, TABLE, tiles);
    drawing.canvas.set(-1, -1, 4);
    assert.strictEqual(tiles[5], 4);
    assert.throws(() => new Drawing(3, 3, TABLE, tiles), RangeError);
  });
});
