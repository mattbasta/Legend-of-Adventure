import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Course, type Heading, steer } from "../src/client/steering.ts";

const STILL: Heading = [0, 0];
const SIDES: Heading[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const standing = (direction: Heading): Course => ({
  velocity: STILL,
  direction,
});
const walking = (direction: Heading): Course => ({
  velocity: direction,
  direction,
});

describe("steer", () => {
  it("turns to a wall on any side, from any other", () => {
    for (const wall of SIDES) {
      for (const facing of SIDES.filter((side) => side !== wall)) {
        assert.deepEqual(steer(standing(facing), wall, STILL), standing(wall));
      }
    }
  });

  it("says so once, however long the key is held", () => {
    for (const wall of SIDES) {
      assert.equal(steer(standing(wall), wall, STILL), null);
    }
  });

  it("stops at a wall, still facing it", () => {
    for (const wall of SIDES) {
      assert.deepEqual(steer(walking(wall), wall, STILL), standing(wall));
    }
  });

  it("looks where it is going when a wall takes half of a diagonal", () => {
    assert.deepEqual(steer(walking([1, -1]), [1, -1], [1, 0]), walking([1, 0]));
    assert.equal(steer(walking([1, 0]), [1, -1], [1, 0]), null);
  });

  it("faces into a corner that lets it go neither way", () => {
    assert.deepEqual(
      steer(standing([0, 1]), [1, -1], STILL),
      standing([1, -1]),
    );
  });

  it("sets off, carries on and turns in the open", () => {
    assert.deepEqual(steer(standing([0, 1]), [1, 0], [1, 0]), walking([1, 0]));
    assert.equal(steer(walking([1, 0]), [1, 0], [1, 0]), null);
    assert.deepEqual(steer(walking([1, 0]), [0, 1], [0, 1]), walking([0, 1]));
  });

  it("keeps facing the same way once the keys are let go", () => {
    assert.deepEqual(steer(walking([-1, 0]), STILL, STILL), standing([-1, 0]));
    assert.equal(steer(standing([-1, 0]), STILL, STILL), null);
    // Nobody has turned the player yet.
    assert.equal(steer(standing(STILL), STILL, STILL), null);
  });
});
