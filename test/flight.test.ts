import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FLIGHT_MS, flightOffset } from "../src/client/flight.ts";

describe("flightOffset", () => {
  const from = { x: 50, y: 50 };
  const to = { x: 51.5, y: 49 };

  it("starts where the item left", () => {
    assert.deepEqual(flightOffset(from, to, 0), { x: -1.5, y: 1 });
  });

  it("ends where the item landed, and stays there", () => {
    for (const ms of [FLIGHT_MS, FLIGHT_MS + 1, 600_000]) {
      assert.deepEqual(flightOffset(from, to, ms), { x: 0, y: 0 });
    }
  });

  it("moves steadily across, over a hop", () => {
    const middle = flightOffset(from, to, FLIGHT_MS / 2);
    assert.equal(middle.x, -0.75);
    assert.ok(middle.y < 0.5, "higher than the straight line");

    const steps = Array.from(
      { length: 21 },
      (_, i) => flightOffset(from, to, (FLIGHT_MS * i) / 20).x,
    );
    assert.ok(steps.every((x, i) => i === 0 || x > steps[i - 1]!));
  });

  it("has not left yet if the clock was set back", () => {
    assert.deepEqual(flightOffset(from, to, -5000), flightOffset(from, to, 0));
  });
});
