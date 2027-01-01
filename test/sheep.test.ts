import { describe, it } from "node:test";
import * as assert from "assert";

import { Sheep } from "../src/entities/species/sheep.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const makeSheep = (region: FakeRegion, x = 50, y = 50): Sheep =>
  region.place(new Sheep(region), x, y);

/** Somebody for a sheep to be hit by, standing where they are put. */
const addAttacker = (region: FakeRegion, x: number, y: number, eid = "p1") =>
  region.addDummy({ eid, type: EntityType.player, x, y });

const soundsOf = (region: FakeRegion, name: string) =>
  region.eventsOfType("sound").filter((event) => event.sound.startsWith(name));

const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): number => Math.hypot(a.x - b.x, a.y - b.y);

/** How long the sheep spends moving and standing, stretch by stretch. */
function stretches(region: FakeRegion, sheep: Sheep, forMs: number) {
  const found: Array<{ moving: boolean; ms: number }> = [];
  const until = region.now + forMs;
  while (region.now < until) {
    region.tick();
    const moving = sheep.movement.moving;
    const last = found.at(-1);
    if (last?.moving === moving) {
      last.ms += TICK_MS;
    } else {
      found.push({ moving, ms: TICK_MS });
    }
  }
  // Both ends were cut short by when we started and stopped watching.
  return found.slice(1, -1);
}

describe("Sheep", () => {
  it("describes itself for the client", () => {
    const sheep = makeSheep(new FakeRegion());
    assert.deepStrictEqual(sheep.describe(), {
      proto: "animal",
      image: "sheep",
      speed: 0.002,
      nametag: "Innocent Sheep",
      movement: null,
    });
  });

  it("starts wandering and broadcasts a sheepBounce location update", () => {
    const region = new FakeRegion();
    const sheep = makeSheep(region);

    region.advance(1000);

    const [first] = region.locationUpdates(sheep.eid);
    assert.ok(first, "expected at least one location update");
    assert.strictEqual(first.movement, "sheepBounce");
    assert.notDeepStrictEqual(first.velocity, [0, 0]);
  });

  it("alternates drifting with resting, and stops bouncing to rest", () => {
    const region = new FakeRegion();
    const sheep = makeSheep(region);

    const seen = stretches(region, sheep, 120_000);

    assert.ok(seen.length > 20, `only ${seen.length} stretches in two minutes`);
    for (const { moving, ms } of seen) {
      const [min, max] = moving ? [1000, 4000] : [1000, 3000];
      assert.ok(
        ms >= min && ms <= max + TICK_MS,
        `${moving ? "drifted" : "rested"} for ${ms}ms`,
      );
    }
    for (const { velocity, movement } of region.locationUpdates(sheep.eid)) {
      const still = velocity[0] === 0 && velocity[1] === 0;
      assert.strictEqual(movement, still ? null : "sheepBounce");
    }
  });

  it("moves over time and stays inside the level", () => {
    for (const [x, y] of [
      [50, 50],
      [2, 3],
      [97, 98],
    ] as const) {
      const region = new FakeRegion();
      const sheep = makeSheep(region, x, y);

      region.advance(30_000);

      assert.ok(sheep.x !== x || sheep.y !== y, "expected it to have moved");
      assert.ok(sheep.x >= 1 && sheep.x <= 98, `x out of bounds: ${sheep.x}`);
      assert.ok(sheep.y >= 2 && sheep.y <= 99, `y out of bounds: ${sheep.y}`);
    }
  });

  it("never walks into hitmap walls", () => {
    const region = new FakeRegion();
    // Wall off a tight pen around the spawn point.
    for (let i = 46; i <= 54; i++) {
      region.hitmap.set(i, 46);
      region.hitmap.set(i, 54);
      region.hitmap.set(46, i);
      region.hitmap.set(54, i);
    }
    const sheep = makeSheep(region);

    for (let t = 0; t < 60_000; t += TICK_MS) {
      region.tick();
      assert.ok(
        sheep.x > 46 && sheep.x < 54 && sheep.y > 46 && sheep.y < 55,
        `sheep escaped the pen at (${sheep.x}, ${sheep.y})`,
      );
    }
  });

  it("bleats every 8 to 20 seconds", () => {
    const region = new FakeRegion();
    makeSheep(region);
    const bleatedAt: number[] = [0];
    while (region.now < 120_000) {
      const before = soundsOf(region, "bleat").length;
      region.tick();
      if (soundsOf(region, "bleat").length > before) {
        bleatedAt.push(region.now);
      }
    }

    assert.ok(bleatedAt.length > 6, "expected bleating to go on");
    bleatedAt.slice(1).forEach((at, i) => {
      const gap = at - bleatedAt[i]!;
      assert.ok(gap >= 8_000 && gap <= 20_000 + TICK_MS, `gap of ${gap}ms`);
    });
  });

  it("flees and grunts when attacked, and dies after enough hits", () => {
    const region = new FakeRegion();
    const sheep = makeSheep(region);
    const attacker = addAttacker(region, 50.2, 50.2);
    region.advance(200);

    region.strike(attacker.eid, sheep);
    region.tick();

    assert.deepStrictEqual(region.eventsOfType("particles"), [
      {
        type: "particles",
        origin: sheep.eid,
        macro: "bloodspatter",
        count: 5,
        x: 0.5,
        y: 0,
        on: sheep.eid,
      },
    ]);
    assert.strictEqual(soundsOf(region, "sheep_hurt").length, 1);

    const before = distance(sheep, attacker);
    region.advance(3000);
    assert.ok(
      distance(sheep, attacker) > before + 1.5,
      "expected the sheep to run away",
    );
    assert.strictEqual(region.eventsOfType("entityDied").length, 0);

    // 20 health, 10 damage per hit: one more kills it.
    region.strike(attacker.eid, sheep);
    region.tick();

    assert.strictEqual(region.eventsOfType("entityDied").length, 1);
    assert.ok(!region.has(sheep.eid), "dead sheep should leave the region");
  });

  it("announces a turn on the tick it makes it, from where it stands", () => {
    const region = new FakeRegion();
    const sheep = makeSheep(region);
    addAttacker(region, 50.2, 50.2);
    region.strike("p1", sheep);

    // Struck before it ever moved, so the only turn is the one to run.
    region.tick();

    const [update] = region.locationUpdates(sheep.eid);
    assert.ok(update, "expected to hear about it at once");
    assert.deepStrictEqual([update.x, update.y], [50, 50]);
  });

  it("goes back to wandering once it has got away", () => {
    const region = new FakeRegion();
    const sheep = makeSheep(region);
    const attacker = addAttacker(region, 50.2, 50.2);
    region.advance(200);
    region.strike(attacker.eid, sheep);

    // Fifteen tiles at a sheep's pace is some twenty seconds, long enough for
    // the timers of whatever drift the blow interrupted to have run out.
    while (distance(sheep, attacker) < 15) {
      region.tick();
      assert.ok(region.now < 40_000, "expected it to get clear");
    }

    const seen = stretches(region, sheep, 60_000);
    assert.ok(seen.length > 10, "expected it to be drifting and resting again");
  });

  it("keeps its unhurried pace after being startled mid-drift", () => {
    const region = new FakeRegion();
    const sheep = makeSheep(region);
    region.advance(500);
    assert.ok(sheep.movement.moving, "expected to interrupt a drift");

    // Struck by someone who is gone a moment later. The interrupted drift's
    // timers are still due and must not cut later ones short.
    addAttacker(region, 50.2, 50.2);
    region.strike("p1", sheep);
    region.advance(300);
    region.removeDummy("p1");
    region.tick();

    const seen = stretches(region, sheep, 60_000);
    assert.ok(seen.length > 10, "expected it to be drifting and resting again");
    for (const { moving, ms } of seen) {
      assert.ok(ms >= 1000, `${moving ? "drifted" : "rested"} for ${ms}ms`);
    }
  });

  it("pays no attention to bystanders, or to blows that miss", () => {
    const course = (interfere: (region: FakeRegion) => void) => {
      const region = new FakeRegion();
      const sheep = makeSheep(region);
      interfere(region);
      region.advance(10_000);
      return region.locationUpdates(sheep.eid);
    };

    const undisturbed = course(() => {});
    assert.deepStrictEqual(
      course((region) => {
        addAttacker(region, 51, 50);
        region.strike("p1", { x: 55, y: 50 });
      }),
      undisturbed,
    );
  });

  it("drops meat about half the time, scattered around where it fell", () => {
    const drops: Array<{ x: number; y: number }> = [];
    const FLOCK = 200;
    for (let seed = 0; seed < FLOCK; seed++) {
      const region = new FakeRegion({ seed });
      const sheep = makeSheep(region);
      region.strike("p1", sheep);
      region.strike("p1", sheep);
      region.tick();

      assert.ok(!region.has(sheep.eid));
      assert.ok(region.items.length <= 1);
      for (const { code, x, y } of region.items) {
        assert.strictEqual(code, "f5");
        drops.push({ x: x - 50, y: y - 50 });
      }
    }

    assert.ok(
      drops.length > FLOCK * 0.4 && drops.length < FLOCK * 0.6,
      `${drops.length} of ${FLOCK} dropped meat`,
    );
    for (const axis of ["x", "y"] as const) {
      const offsets = drops.map((drop) => drop[axis]);
      assert.ok(Math.max(...offsets) <= 1.5 && Math.min(...offsets) >= -1.5);
      assert.ok(Math.max(...offsets) > 1 && Math.min(...offsets) < -1);
    }
  });
});
