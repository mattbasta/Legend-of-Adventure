import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FixedStep } from "../src/client/fixedStep.ts";

/** Runs `seconds` of frames at a refresh rate, returning the steps in each. */
function run(hz: number, seconds: number): number[] {
  const clock = new FixedStep(30, 250, 0);
  return Array.from(
    { length: hz * seconds },
    (_, i) => clock.advance(((i + 1) * 1000) / hz).steps,
  );
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

describe("FixedStep", () => {
  it("runs at the same speed whatever the refresh rate", () => {
    for (const hz of [24, 30, 60, 75, 120, 144, 240]) {
      const steps = sum(run(hz, 9));
      // 9000 / 30, give or take a step that rounding puts in the next frame.
      assert.ok(steps === 300 || steps === 299, `${steps} steps at ${hz}Hz`);
    }
  });

  it("spreads the steps out evenly", () => {
    assert.ok(run(60, 5).every((steps) => steps <= 1));
    assert.ok(run(24, 5).every((steps) => steps === 1 || steps === 2));
  });

  it("carries what is left over into the next frame", () => {
    const clock = new FixedStep(30, 250, 0);
    assert.equal(clock.advance(20).steps, 0);
    assert.equal(clock.advance(40).steps, 1);
    assert.equal(clock.advance(59).steps, 0);
    assert.equal(clock.advance(60).steps, 1);
  });

  it("caps the catch-up and reports the rest as skipped", () => {
    const clock = new FixedStep(30, 250, 0);
    assert.deepEqual(clock.advance(60_000), { steps: 8, skippedMs: 59_750 });
    // The 10ms left over still count; the skipped time does not come back.
    assert.deepEqual(clock.advance(60_020), { steps: 1, skippedMs: 0 });
  });

  it("owes nothing after a reset", () => {
    const clock = new FixedStep(30, 250, 0);
    clock.advance(29);
    clock.reset(10_000);
    assert.deepEqual(clock.advance(10_029), { steps: 0, skippedMs: 0 });
    assert.equal(clock.advance(10_030).steps, 1);
  });

  it("ignores a frame that began before the reset", () => {
    const clock = new FixedStep(30, 250, 0);
    clock.reset(100);
    assert.deepEqual(clock.advance(95), { steps: 0, skippedMs: 0 });
    assert.equal(clock.advance(130).steps, 1);
  });
});
