import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { NowAndThen } from "../src/client/nowAndThen.ts";
import { PLACES } from "../src/client/places.ts";
import { AMBIENT_SOUNDS, STEP_SOUNDS } from "../src/client/soundTable.ts";
import { disposeAllRegions, getRegion } from "../src/regions.ts";
import type { RegionType } from "../src/shared/regionType.ts";
import { WorldType } from "../src/terrainGen/constants.ts";

afterEach(disposeAllRegions);

describe("places", () => {
  it("are all told apart by the server", () => {
    const regions: Record<RegionType, Parameters<typeof getRegion>> = {
      field: [WorldType.Overworld, "field", 0, 0],
      house: ["overworld,field:0:0", "house", 0, 0],
      shop: ["overworld,field:0:0", "shop", 0, 0],
      dungeon: ["overworld,field:1:0", "dungeon", 0, 0],
    };
    for (const [kind, where] of Object.entries(regions)) {
      assert.equal(getRegion(...where)!.describe().kind, kind);
    }
  });

  it("use every ambient sound, and have all of them come from in earshot", () => {
    const occasions = Object.values(PLACES).flatMap((p) => p.nowAndThen);
    assert.deepEqual([...new Set(occasions.map(({ sound }) => sound))].sort(), [
      ...AMBIENT_SOUNDS,
    ]);
    for (const { sound, every, distance } of occasions) {
      assert.ok(every[0] >= 1 && every[0] < every[1], sound);
      assert.ok(distance[0] < distance[1] && distance[1] < 25, sound);
    }
  });
});

it("every kind of footstep is heard somewhere", () => {
  const steps = new Set(Object.values(PLACES).map(({ step }) => step));
  assert.deepEqual([...steps].sort(), [...STEP_SOUNDS]);
});

describe("NowAndThen", () => {
  function setUp(random = 0.5) {
    const timers: { callback: () => void; ms: number }[] = [];
    const happened: string[] = [];
    const ambience = new NowAndThen<{
      name: string;
      every: readonly [number, number];
    }>({
      happen: ({ name }) => happened.push(name),
      schedule(callback, ms) {
        const timer = { callback, ms };
        timers.push(timer);
        return () => void timers.splice(timers.indexOf(timer), 1);
      },
      random: () => random,
    });
    const next = () => timers.shift()!.callback();
    return { ambience, timers, happened, next };
  }
  const drip = { name: "drip", every: [2, 4] } as const;
  const bird = { name: "bird", every: [10, 20] } as const;

  it("waits first, and again after each time", () => {
    const { ambience, timers, happened, next } = setUp();
    ambience.start([drip]);
    assert.deepEqual(happened, []);
    assert.deepEqual(
      timers.map(({ ms }) => ms),
      [3000],
    );
    next();
    next();
    assert.deepEqual(happened, ["drip", "drip"]);
    assert.equal(timers.length, 1);
  });

  it("forgets what was to happen in the last place", () => {
    const { ambience, timers, happened, next } = setUp(1);
    ambience.start([drip]);
    next();
    ambience.start([bird]);
    assert.deepEqual(
      timers.map(({ ms }) => ms),
      [20_000],
    );
    next();
    assert.deepEqual(happened, ["drip", "bird"]);
    ambience.start([]);
    assert.equal(timers.length, 0);
  });
});
