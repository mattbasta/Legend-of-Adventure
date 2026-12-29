import { describe, it } from "node:test";
import * as assert from "assert";

import { Hitmap } from "../src/terrain.ts";

describe("Hitmap.push", () => {
  const body = { x: 5, y: 6, width: 0.5, height: 0.5 };
  const near = (at: { x: number; y: number }, x: number, y: number) =>
    assert.ok(
      Math.abs(at.x - x) < 1e-9 && Math.abs(at.y - y) < 1e-9,
      `${at.x}, ${at.y}`,
    );

  it("goes all the way over open ground", () => {
    near(new Hitmap(10, 10).push(body, 1.5, -1.5), 6.5, 4.5);
  });

  it("stops at a wall on any side", () => {
    const h = new Hitmap(10, 10);
    h.fillArea(3, 3, 5, 5);
    h.unset(5, 5);
    near(h.push(body, 1.5, 0), 5.5, 6);
    near(h.push(body, -1.5, 0), 5, 6);
    near(h.push(body, 0, 1.5), 5, 6);
    near(h.push(body, 0, -1.5), 5, 5.5);
  });

  it("does not jump a thin wall, or cut a corner", () => {
    const h = new Hitmap(10, 10);
    h.set(6, 5);
    near(h.push(body, 3, 0), 5.5, 6);
    // Clear to the right and clear below, but not diagonally.
    const corner = new Hitmap(10, 10);
    corner.set(6, 6);
    near(corner.push(body, 1, 1), 6, 6);
  });

  it("stays inside the level, even when it starts outside", () => {
    const h = new Hitmap(10, 10);
    near(h.push({ ...body, x: 9 }, 3, 9), 9.5, 10);
    near(h.push({ ...body, x: 0.2 }, -3, -9), 0, 0.5);
    near(h.push({ ...body, x: 10, y: 0 }, 0, 0), 9.5, 0.5);
  });

  it("can leave a wall it starts out in", () => {
    const h = new Hitmap(10, 10);
    h.set(5, 5);
    near(h.push(body, 1.2, 0), 6.2, 6);
  });
});

describe("Hitmap", () => {
  it("sets and gets properly", () => {
    const h = new Hitmap(10, 10);
    h.set(0, 0);
    h.set(0, 1);
    for (let i = 1; i < 10; i++) {
      h.set(i, i);
    }

    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 10; j++) {
        assert.strictEqual(
          h.get(i, j),
          i === j || (i === 0 && j === 1),
          `Should have gotten the correct position for (${i}, ${j})`,
        );
      }
    }
  });

  it("unsets properly", () => {
    const h = new Hitmap(10, 10);
    for (let i = 0; i < 8; i++) {
      h.set(0, i);
    }

    assert.ok(!h.get(0, 8));
    for (let i = 0; i < 8; i++) {
      assert.ok(h.get(0, i));
    }

    for (let i = 0; i < 8; i++) {
      h.unset(0, i);
    }
    for (let i = 0; i < 8; i++) {
      assert.ok(!h.get(0, i));
    }
  });

  it("converts to an array with toArray", () => {
    const h = new Hitmap(4, 4);
    h.set(0, 0);
    h.set(1, 1);
    h.set(2, 2);
    h.set(3, 3);

    assert.deepStrictEqual(h.toArray(), [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ]);
  });
});
