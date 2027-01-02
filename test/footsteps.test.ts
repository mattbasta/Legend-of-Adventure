import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  FOOTSTEPS,
  FOOTWEAR,
  Strides,
  type Walker,
} from "../src/client/footsteps.ts";
import { EntityType } from "../src/shared/entityType.ts";
import { INANIMATE_TYPES } from "../src/types.ts";

const STEP_MS = 30;

describe("the footsteps of each type", () => {
  it("are there for everybody who walks, and for no one else", () => {
    const silent = Object.values(EntityType).filter((type) => !FOOTSTEPS[type]);
    assert.deepEqual(new Set(silent), INANIMATE_TYPES);
  });

  it("are within reason", () => {
    for (const [type, { heft, cadence, footwear }] of Object.entries(
      FOOTSTEPS,
    )) {
      assert.ok(heft >= 0 && heft <= 1, type);
      assert.ok(cadence > 0 && cadence <= 5, type);
      assert.ok(Object.hasOwn(FOOTWEAR, footwear), type);
    }
  });
});

describe("Strides", () => {
  const makeWalker = (type: EntityType): Walker => ({
    type,
    velocity: [1, 0],
  });

  /** When somebody put a foot down, in milliseconds. */
  function follow(
    strides: Strides,
    walker: Walker,
    seconds: number,
    steer: (ms: number) => void = () => {},
  ) {
    const steps: number[] = [];
    for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
      steer(ms);
      for (const _ of strides.tick(STEP_MS, [walker])) steps.push(ms);
    }
    return steps;
  }

  it("come as often as the type says", () => {
    for (const type of Object.keys(FOOTSTEPS) as EntityType[]) {
      const steps = follow(new Strides(), makeWalker(type), 60);
      const { cadence } = FOOTSTEPS[type]!;
      assert.ok(Math.abs(steps.length - 60 * cadence) <= 1, type);
      const gaps = steps.slice(1).map((at, i) => at - steps[i]!);
      const usual = 1000 / cadence;
      assert.ok(
        gaps.every((gap) => Math.abs(gap - usual) <= STEP_MS),
        type,
      );
    }
  });

  it("come from nobody who stands still, or has none", () => {
    const still: Walker = { type: EntityType.player, velocity: [0, 0] };
    assert.deepEqual(follow(new Strides(), still, 10), []);
    const pot = makeWalker(EntityType.pot);
    assert.deepEqual(follow(new Strides(), pot, 10), []);
  });

  it("begin soon after somebody starts to walk", () => {
    const strides = new Strides(() => 0);
    const walker: Walker = { type: EntityType.player, velocity: [0, 0] };
    follow(strides, walker, 2);
    walker.velocity = [0, -1];
    const [first] = follow(strides, walker, 1);
    assert.ok(first! > 50 && first! < 150, `${first} ms`);
  });

  it("do not come any faster for stopping all the time", () => {
    const walker = makeWalker(EntityType.player);
    const steps = follow(new Strides(), walker, 30, (ms) => {
      walker.velocity = ms % 60 ? [0, 0] : [1, 0];
    });
    assert.ok(steps.length > 10);
    assert.ok(steps.length <= 30 * FOOTSTEPS.player!.cadence + 1);
  });

  it("are not in step with each other", () => {
    let next = 0;
    const strides = new Strides(() => (next += 0.25) % 1);
    const walkers = [1, 2, 3].map(() => makeWalker(EntityType.soldier));
    const firsts = walkers.map(() => 0);
    for (let ms = 0; ms < 1000; ms += STEP_MS) {
      for (const [walker] of strides.tick(STEP_MS, walkers)) {
        firsts[walkers.indexOf(walker)] ||= ms;
      }
    }
    assert.equal(new Set(firsts).size, 3);
  });
});
