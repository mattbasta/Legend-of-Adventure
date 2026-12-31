import { describe, it } from "node:test";
import * as assert from "assert";

import { FANGS, HURT_DISTANCE } from "../src/entities/constants.ts";
import { cooldownOf } from "../src/entities/entity.ts";
import { Wolf } from "../src/entities/species/wolf.ts";
import { EntityType } from "../src/types.ts";
import { type Dummy, FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const HOWL_PAUSE_MS = 4_000;

const makeWolf = (region: FakeRegion): Wolf =>
  region.place(new Wolf(region), 50, 50);

const addPlayer = (region: FakeRegion, x: number, y: number): Dummy =>
  region.addDummy({ eid: "p1", type: EntityType.player, x, y });

const howls = (region: FakeRegion): number =>
  region.eventsOfType("sound").filter((event) => event.sound === "wolf_howl")
    .length;

const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Runs the clock with `dummy` always `gap` tiles east of the wolf. */
function shadow(
  region: FakeRegion,
  wolf: Wolf,
  dummy: Dummy,
  gap: number,
  forMs: number,
): void {
  for (let t = 0; t < forMs; t += TICK_MS) {
    dummy.x = wolf.x + gap;
    dummy.y = wolf.y;
    region.tick();
  }
}

describe("Wolf", () => {
  it("describes itself for the client", () => {
    assert.deepStrictEqual(makeWolf(new FakeRegion()).describe(), {
      proto: "animal",
      image: "wolf",
      speed: 0.003,
      nametag: "Big Bad Wolf",
    });
  });

  it("converges on a player it sees, and strikes once within reach", () => {
    for (const [x, y] of [
      [60, 50],
      [44, 43],
      [50, 62],
    ] as const) {
      const region = new FakeRegion();
      const wolf = makeWolf(region);
      const player = addPlayer(region, x, y);
      const strikes = () => region.eventsOfType("attack");

      while (strikes().length === 0) {
        region.tick();
        assert.ok(region.now < 10_000, "expected it to arrive within 10s");
        assert.strictEqual(
          strikes().length > 0,
          distance(wolf, player) <= HURT_DISTANCE,
          `at ${distance(wolf, player)} tiles`,
        );
      }

      assert.deepStrictEqual(strikes()[0], {
        type: "attack",
        origin: wolf.eid,
        x: x + 0.5,
        y: y - 0.5,
        weapon: FANGS,
      });
    }
  });

  it("takes a second and a half between bites, whoever it is biting", () => {
    const region = new FakeRegion();
    const wolf = makeWolf(region);
    const bites: number[] = [];
    const watch = (forMs: number) => {
      for (const until = region.now + forMs; region.now < until;) {
        const before = region.eventsOfType("attack").length;
        region.tick();
        if (region.eventsOfType("attack").length > before) {
          bites.push(region.now);
        }
      }
    };

    const player = addPlayer(region, 50.5, 50);
    watch(5_000);
    // Something new to bite does not get it a bite any sooner.
    region.removeDummy(player.eid);
    region.addDummy({ eid: "p2", type: EntityType.player, x: wolf.x, y: 50 });
    watch(5_000);

    const [first, ...rest] = bites;
    assert.ok(first! <= 2 * TICK_MS, "expected the first bite at once");
    assert.deepStrictEqual(
      rest,
      rest.map((_, i) => first! + (i + 1) * cooldownOf(FANGS)),
    );
    assert.strictEqual(bites.length, 7);
  });

  it("ignores items, chests and pots, however close", () => {
    const wander = (furnish: boolean) => {
      const region = new FakeRegion();
      const wolf = makeWolf(region);
      if (furnish) {
        for (const type of ["item", "chest", "pot"] as const) {
          region.addDummy({ eid: type, type, x: 50.5, y: 50 });
        }
      }
      region.advance(20_000);
      assert.strictEqual(region.eventsOfType("attack").length, 0);
      return region.locationUpdates(wolf.eid);
    };
    assert.deepStrictEqual(wander(true), wander(false));
  });

  it("drifts on as usual when the only prey is too far to chase", () => {
    // Within sight, at 20, but past the 15 at which a chase is given up.
    const wander = (gap: number | null) => {
      const region = new FakeRegion();
      const wolf = makeWolf(region);
      if (gap === null) {
        region.advance(20_000);
      } else {
        shadow(region, wolf, addPlayer(region, 0, 0), gap, 20_000);
      }
      return region.locationUpdates(wolf.eid);
    };

    const alone = wander(null);
    assert.ok(alone.length > 5, "expected it to be drifting and resting");
    assert.deepStrictEqual(wander(15.5), alone);
    assert.deepStrictEqual(wander(19.5), alone);
  });

  it("gives up on prey that gets away, and goes back to drifting", () => {
    const region = new FakeRegion();
    const wolf = makeWolf(region);
    const player = addPlayer(region, 60, 50);
    region.advance(1000);
    assert.ok(wolf.x > 52, "expected it to be on its way");

    player.x = wolf.x + 40;
    region.advance(300);
    const chased = region.locationUpdates(wolf.eid).length;
    region.advance(12_000);

    const since = region.locationUpdates(wolf.eid).slice(chased);
    assert.ok(since.some(({ velocity }) => String(velocity) === "0,0"));
    assert.ok(since.some(({ velocity }) => String(velocity) !== "0,0"));
  });

  it("howls every 15 to 30 seconds, standing still for 4 to do it", () => {
    const region = new FakeRegion();
    const wolf = makeWolf(region);
    let resumedAt = 0;

    for (let heard = 0; heard < 8; heard++) {
      while (howls(region) === heard) {
        region.tick();
        assert.ok(region.now < resumedAt + 31_000, "expected a howl by now");
      }
      const howledAt = region.now;
      assert.ok(howledAt - resumedAt >= 15_000, "howled too soon");

      const { x, y } = wolf;
      region.advance(HOWL_PAUSE_MS - TICK_MS);
      assert.deepStrictEqual([wolf.x, wolf.y], [x, y], "moved while howling");
      region.advance(TICK_MS);
      assert.ok(wolf.movement.moving, "expected it to move on after 4s");
      resumedAt = region.now;
    }
  });

  it("does not stop to howl in the middle of a chase", () => {
    const region = new FakeRegion();
    const wolf = makeWolf(region);
    const player = addPlayer(region, 55, 50);

    // Round and round: always five tiles off, and never cornered.
    for (let t = 0; t < 90_000; t += TICK_MS) {
      const angle = t / 5_000;
      player.x = wolf.x + 5 * Math.cos(angle);
      player.y = wolf.y + 5 * Math.sin(angle);
      region.tick();
      assert.ok(wolf.movement.moving);
    }
    assert.strictEqual(howls(region), 0);

    region.removeDummy(player.eid);
    region.advance(31_000);
    assert.ok(howls(region) >= 1, "expected it to take up howling again");
  });

  it("breaks off a howl to give chase", () => {
    const region = new FakeRegion();
    const wolf = makeWolf(region);
    while (howls(region) === 0) {
      region.tick();
    }
    const from = wolf.x;
    addPlayer(region, wolf.x + 5, wolf.y);
    region.advance(1000);
    assert.ok(wolf.x > from + 2, "expected it to be on its way");
  });

  it("stands up to two blows, and runs from the third", () => {
    const region = new FakeRegion();
    const wolf = makeWolf(region);
    const player = addPlayer(region, 49, 50);
    for (const kind of ["chasing", "chasing", "fleeing"] as const) {
      region.strike(player.eid, wolf);
      region.tick();
      assert.strictEqual(wolf.behavior.current.kind, kind);
    }
    // It comes back for more as soon as it feels safe, so look all the time.
    let furthest = 0;
    for (let t = 0; t < 6_000; t += TICK_MS) {
      region.tick();
      furthest = Math.max(furthest, distance(wolf, player));
    }
    assert.ok(furthest >= 15, `no further than ${furthest}`);
  });

  it("lets go of another wolf after five seconds, for fresh prey", () => {
    const region = new FakeRegion();
    const wolf = makeWolf(region);
    const other = region.addDummy({
      eid: "w",
      type: EntityType.wolf,
      x: 55,
      y: 50,
    });
    region.strike(other.eid, wolf);
    region.tick();
    const from = region.now;
    const player = addPlayer(region, 50, 60);
    while (region.now < from + 4_900) {
      shadow(region, wolf, other, 5, TICK_MS);
      if (region.now === from + 3_000) {
        // Another blow from the same wolf does not start the clock over.
        region.strike(other.eid, wolf);
      }
      assert.deepStrictEqual(wolf.behavior.current, {
        kind: "chasing",
        target: other.eid,
      });
    }
    player.x = wolf.x;
    region.advance(2 * TICK_MS);
    assert.strictEqual(wolf.vitals.health, 20, "expected both blows to land");
    assert.deepStrictEqual(wolf.behavior.current, {
      kind: "chasing",
      target: player.eid,
    });
  });

  it("dies at the fourth blow and always drops meat", () => {
    for (let seed = 0; seed < 50; seed++) {
      const region = new FakeRegion({ seed });
      const wolf = makeWolf(region);
      for (let blow = 1; blow <= 4; blow++) {
        assert.ok(region.has(wolf.eid), `dead before blow ${blow}`);
        region.strike("p1", wolf);
        region.tick();
      }

      assert.strictEqual(region.eventsOfType("entityDied").length, 1);
      assert.ok(!region.has(wolf.eid));
      assert.deepStrictEqual(
        region.items.map(({ code }) => code),
        ["f5"],
      );
    }
  });
});
