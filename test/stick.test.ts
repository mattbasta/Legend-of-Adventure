import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Stick } from "../src/client/stick.ts";

/** Pushes `far`, at an angle in degrees, clockwise from the top. */
function pushAt(stick: Stick, degrees: number, far = 40) {
  const angle = (degrees * Math.PI) / 180;
  stick.push(Math.sin(angle) * far, -Math.cos(angle) * far);
}

const HEADINGS = {
  0: [0, -1],
  45: [1, -1],
  90: [1, 0],
  135: [1, 1],
  180: [0, 1],
  225: [-1, 1],
  270: [-1, 0],
  315: [-1, -1],
};

describe("Stick", () => {
  it("goes in eight directions, whichever it comes from", () => {
    const stick = new Stick();
    Object.entries(HEADINGS).forEach(([degrees, heading], i) => {
      for (const from of Object.keys(HEADINGS)) {
        pushAt(stick, Number(from));
        pushAt(stick, Number(degrees));
        assert.deepEqual(stick.heading, heading);
        assert.equal(stick.frame, i + 1);
      }
    });
  });

  it("stands still until the thumb has gone a little way", () => {
    const stick = new Stick();
    assert.deepEqual(stick.heading, [0, 0]);
    pushAt(stick, 90, 13);
    assert.deepEqual(stick.heading, [0, 0]);
    assert.equal(stick.frame, 0);
    pushAt(stick, 90, 15);
    assert.deepEqual(stick.heading, [1, 0]);
    pushAt(stick, 90, 13);
    assert.deepEqual(stick.heading, [0, 0]);
  });

  it("does not waver between two directions", () => {
    const stick = new Stick();
    pushAt(stick, 0);
    // Halfway is at 22.5, and it takes 4.5 more to change over, either way.
    pushAt(stick, 26);
    assert.deepEqual(stick.heading, [0, -1]);
    pushAt(stick, 28);
    assert.deepEqual(stick.heading, [1, -1]);
    pushAt(stick, 19);
    assert.deepEqual(stick.heading, [1, -1]);
    pushAt(stick, 17);
    assert.deepEqual(stick.heading, [0, -1]);
    // And where the angles start over.
    pushAt(stick, 180);
    pushAt(stick, -156);
    assert.deepEqual(stick.heading, [0, 1]);
    pushAt(stick, -152);
    assert.deepEqual(stick.heading, [-1, 1]);
  });

  it("stops when the thumb is lifted", () => {
    const stick = new Stick();
    pushAt(stick, 90);
    stick.release();
    assert.deepEqual(stick.heading, [0, 0]);
    assert.deepEqual(stick.knob, { x: 0, y: 0 });
    pushAt(stick, 180);
    assert.deepEqual(stick.heading, [0, 1]);
  });

  it("lets go until the thumb comes back to the middle", () => {
    const stick = new Stick();
    pushAt(stick, 0);
    stick.letGo();
    assert.deepEqual(stick.heading, [0, 0]);
    // Or coming out of a door would lead straight back in.
    pushAt(stick, 5);
    pushAt(stick, 180);
    assert.deepEqual(stick.heading, [0, 0]);
    stick.push(3, 3);
    pushAt(stick, 180);
    assert.deepEqual(stick.heading, [0, 1]);
  });

  it("lets go until the thumb is lifted", () => {
    const stick = new Stick();
    pushAt(stick, 0);
    stick.letGo();
    stick.release();
    pushAt(stick, 0);
    assert.deepEqual(stick.heading, [0, -1]);
  });

  it("takes no notice of letting go without a thumb", () => {
    const stick = new Stick();
    stick.letGo();
    pushAt(stick, 90);
    assert.deepEqual(stick.heading, [1, 0]);
  });

  it("keeps the knob within reach, on even pixels", () => {
    const stick = new Stick();
    stick.push(0, 9);
    assert.deepEqual(stick.knob, { x: 0, y: 10 });
    stick.push(300, 0);
    assert.deepEqual(stick.knob, { x: 36, y: 0 });
    stick.push(-300, 300);
    assert.deepEqual(stick.knob, { x: -26, y: 26 });
  });
});
