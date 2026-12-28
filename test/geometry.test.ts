import { describe, it } from "node:test";
import * as assert from "assert";

import { distanceBetween, isOn, middleOf } from "../src/geometry.ts";

/** From x 10 to 12, and y 17 to 20: the position is the bottom left corner. */
const BODY = { x: 10, y: 20, width: 2, height: 3 };

describe("geometry", () => {
  it("measures in a straight line, either way", () => {
    const [a, b] = [
      { x: 1, y: 2 },
      { x: 4, y: 6 },
    ];
    assert.strictEqual(distanceBetween(a, b), 5);
    assert.strictEqual(distanceBetween(b, a), 5);
  });

  it("finds the middle of a body", () => {
    assert.deepStrictEqual(middleOf(BODY), { x: 11, y: 18.5 });
  });

  it("knows what is on a body, edges and margin included", () => {
    const margin = { x: 0.5, y: 1 };
    for (const [x, y, on] of [
      [9.5, 18, true],
      [9.49, 18, false],
      [12.5, 18, true],
      [12.51, 18, false],
      [11, 16, true],
      [11, 15.99, false],
      [11, 21, true],
      [11, 21.01, false],
    ] as const) {
      assert.strictEqual(isOn(BODY, { x, y }, margin), on, `${x},${y}`);
    }
  });

  it("is on nothing without real coordinates", () => {
    assert.ok(!isOn(BODY, { x: NaN, y: 18 }, { x: 1, y: 1 }));
  });
});
