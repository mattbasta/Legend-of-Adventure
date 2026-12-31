import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type Course,
  steer,
  walk,
  type Walker,
} from "../src/client/steering.ts";
import type { Heading } from "../src/shared/messages.ts";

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

describe("walk", () => {
  const STEP = 0.225;
  // Room for the left edge from 40 to 45, and for the bottom edge from 41 to 45.
  const at = (x: number, y: number): Walker => ({
    x,
    y,
    hitmap: [40, 46, 45, 40],
  });

  // Just short of the wall on each side, and flush against it.
  const WALLS: [side: Heading, short: Walker, flush: Walker][] = [
    [[1, 0], at(44.9, 43), at(45, 43)],
    [[-1, 0], at(40.1, 43), at(40, 43)],
    [[0, 1], at(42, 44.9), at(42, 45)],
    [[0, -1], at(42, 41.1), at(42, 41)],
  ];

  it("reports the last bit of the way to a wall we already face", () => {
    for (const [side, short, { x, y }] of WALLS) {
      const step = walk(short, side, STEP);
      assert.deepEqual(step, { x, y, moved: STILL, snapped: true });
      // The course is no reason to tell the server.
      assert.equal(steer(standing(side), side, step.moved), null);
    }
  });

  it("reports it once, however long the key is held", () => {
    for (const [side, , flush] of WALLS) {
      const { x, y } = flush;
      assert.deepEqual(walk(flush, side, STEP), {
        x,
        y,
        moved: STILL,
        snapped: false,
      });
    }
  });

  it("reports being pulled to a wall while walking along it", () => {
    const first = walk(at(44.9, 43), [1, 1], STEP);
    assert.deepEqual(first, {
      x: 45,
      y: 43 + STEP,
      moved: [0, 1],
      snapped: true,
    });
    assert.equal(steer(walking([0, 1]), [1, 1], first.moved), null);
    assert.equal(walk(at(first.x, first.y), [1, 1], STEP).snapped, false);

    const second = walk(at(42, 44.9), [1, 1], STEP);
    assert.deepEqual(second, {
      x: 42 + STEP,
      y: 45,
      moved: [1, 0],
      snapped: true,
    });
    assert.equal(walk(at(second.x, second.y), [1, 1], STEP).snapped, false);
  });

  it("has nothing to report in the open, or without a key", () => {
    assert.deepEqual(walk(at(42, 43), [1, 0], STEP), {
      x: 42 + STEP,
      y: 43,
      moved: [1, 0],
      snapped: false,
    });
    const diagonal = walk(at(42, 43), [-1, -1], STEP);
    assert.deepEqual(diagonal.moved, [-1, -1]);
    assert.equal(diagonal.snapped, false);
    assert.ok(
      Math.abs(Math.hypot(diagonal.x - 42, diagonal.y - 43) - STEP) < 1e-9,
    );
    assert.deepEqual(walk(at(44.9, 43), STILL, STEP), {
      x: 44.9,
      y: 43,
      moved: STILL,
      snapped: false,
    });
  });
});
