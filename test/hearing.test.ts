import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOW_HEALTH } from "../src/client/constants.ts";
import { Heart } from "../src/client/heart.ts";
import { CLEAR, HEARD_EFFECTS, hearingWith } from "../src/client/hearing.ts";

describe("hearingWith", () => {
  it("is clear without an effect, or with one that is not for the ears", () => {
    assert.deepEqual(hearingWith(null, 100), CLEAR);
    assert.deepEqual(hearingWith("toString", LOW_HEALTH), CLEAR);
    assert.deepEqual(hearingWith("", 100), CLEAR);
  });

  it("is different with each effect", () => {
    const all = [null, ...HEARD_EFFECTS].map((effect) =>
      JSON.stringify(hearingWith(effect, 100)),
    );
    assert.equal(new Set(all).size, 5);
  });

  it("is more muffled the less health there is, whatever the effect", () => {
    for (const effect of [null, ...HEARD_EFFECTS]) {
      const lows = [100, 29, 15, 1, 0, -40].map(
        (health) => hearingWith(effect, health).low,
      );
      assert.deepEqual(
        lows.toSorted((a, b) => b - a),
        lows,
      );
      assert.equal(lows.at(-1), 800);
      assert.equal(lows.at(-2), 800);
    }
    // The same echo, or the mixer would start it over with every blow.
    assert.ok(hearingWith("drained", 100).echo);
    assert.equal(
      hearingWith("drained", 10).echo,
      hearingWith("drained", 100).echo,
    );
    // The rest of the effect is still there.
    assert.ok(hearingWith("flip", 10).isBackwards);
  });
});

describe("Heart", () => {
  function setUp() {
    const beats: number[] = [];
    let next: { callback: () => void; ms: number } | null = null;
    const heart = new Heart({
      beat: (level) => beats.push(level),
      schedule(callback, ms) {
        const timer = { callback, ms };
        next = timer;
        return () => {
          if (next === timer) next = null;
        };
      },
    });
    const wait = () => {
      const timer = next!;
      next = null;
      timer.callback();
      return timer.ms;
    };
    return { heart, beats, wait, isWaiting: () => next !== null };
  }

  it("is only heard while health is low", () => {
    const { heart, beats, wait, isWaiting } = setUp();
    heart.setHealth(100);
    heart.setHealth(LOW_HEALTH);
    assert.deepEqual([beats.length, isWaiting()], [0, false]);
    heart.setHealth(29);
    assert.equal(beats.length, 1);
    wait();
    assert.equal(beats.length, 2);
    heart.setHealth(80);
    assert.ok(!isWaiting());
  });

  it("beats faster the lower it is, in one rhythm", () => {
    const { heart, beats, wait } = setUp();
    heart.setHealth(25);
    const slow = wait();
    heart.setHealth(5);
    assert.equal(beats.length, 2, "another blow does not add a beat");
    wait();
    const fast = wait();
    assert.ok(fast < slow && fast > 500, `${slow} ms, then ${fast} ms`);
  });

  it("gets quieter, until there is another blow", () => {
    const { heart, beats, wait } = setUp();
    heart.setHealth(20);
    for (let i = 0; i < 20; i++) wait();
    assert.equal(beats[0], 1);
    assert.ok(beats[3]! < beats[2]!);
    assert.equal(beats.at(-1), 0.35);
    // Eating a little is no reason to worry.
    heart.setHealth(25);
    wait();
    assert.equal(beats.at(-1), 0.35);
    heart.setHealth(15);
    wait();
    assert.equal(beats.at(-1), 1);
  });
});
