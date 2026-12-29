import { describe, it } from "node:test";
import * as assert from "assert";

import { Vitals } from "../src/entities/components/vitals.ts";

const blow = (damage: number) => ({ damage, weapon: null });

describe("Vitals", () => {
  it("reports what a blow took, which is no more than was left", () => {
    const vitals = new Vitals(100, 15);
    assert.strictEqual(vitals.apply(blow(10)), 10);
    assert.strictEqual(vitals.apply(blow(10)), 5);
    assert.strictEqual(vitals.apply(blow(0)), 0);
    assert.ok(vitals.dead);
  });

  it("keeps health between nothing and the maximum", () => {
    const vitals = new Vitals(100, 50);
    vitals.heal(75);
    assert.ok(vitals.full);
    vitals.set(500);
    assert.strictEqual(vitals.health, 100);
    vitals.set(-5);
    assert.strictEqual(vitals.health, 0);
  });

  it("lets an immortal lose everything but its life", () => {
    const vitals = new Vitals(20);
    vitals.immortal = true;
    vitals.apply(blow(10));
    assert.strictEqual(vitals.health, 10);
    vitals.apply(blow(10));
    assert.strictEqual(vitals.health, 0);
    assert.ok(!vitals.dead);

    vitals.immortal = false;
    assert.ok(vitals.dead);
  });
});
