import { describe, it } from "node:test";
import * as assert from "assert";

import { DeathWaker } from "../src/entities/species/deathWaker.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { Zombie } from "../src/entities/species/zombie.ts";
import { Faction } from "../src/entities/types.ts";
import { EntityType } from "../src/types.ts";
import {
  FakeRegion,
  type FakeRegionOptions,
  TICK_MS,
} from "./support/fakeRegion.ts";

/** How long a summoning takes, from the first shake to the zombies. */
const SHAKE_MS = 2_500;
/** The longest it waits between one summoning and the next. */
const MAX_INTERVAL_MS = 10_000;
/** The most of its own zombies it will have around at once. */
const MAX_BROOD = 6;

const makeWaker = (region: FakeRegion): DeathWaker =>
  region.place(new DeathWaker(region), 50, 50);

const addPlayer = (region: FakeRegion, x: number, y = 50) =>
  region.addDummy({ eid: "p1", type: EntityType.player, x, y });

/**
 * Walls the waker into a few tiles around 50, 50. It covers a lot of ground
 * otherwise, and tests about who it can see need it to stay put.
 */
const pen = ({ hitmap }: FakeRegion): void => {
  for (let i = 46; i <= 54; i++) {
    hitmap.set(i, 46);
    hitmap.set(i, 54);
    hitmap.set(46, i);
    hitmap.set(54, i);
  }
};

/** A penned waker with a player in plain sight, but well out of the way. */
const makeScene = (options?: FakeRegionOptions) => {
  const region = new FakeRegion(options);
  pen(region);
  const waker = makeWaker(region);
  const player = addPlayer(region, 62);
  return { region, waker, player };
};

/** The bare "start shaking" and "stop shaking" announcements, in order. */
const shakes = (region: FakeRegion, { eid }: DeathWaker) =>
  region
    .eventsOfType("entityUpdated")
    .filter((event) => event.origin === eid)
    .map(({ changes }) => changes)
    .filter((changes) => Object.keys(changes).join() === "movement");

const isShaking = (waker: DeathWaker): boolean =>
  waker.describe().movement === "shake";

/** Ticks until the waker is, or is not, shaking. */
const advanceUntil = (
  region: FakeRegion,
  waker: DeathWaker,
  shaking: boolean,
): void => {
  const giveUpAt = region.now + MAX_INTERVAL_MS + TICK_MS;
  while (isShaking(waker) !== shaking) {
    assert.ok(region.now < giveUpAt, `never became shaking: ${shaking}`);
    region.tick();
  }
};

/** How many of those it has spawned are still here. */
const broodSize = (region: FakeRegion): number =>
  region.spawned.filter(({ eid }) => region.has(eid)).length;

const heard = (region: FakeRegion, sound: string): number =>
  region.eventsOfType("sound").filter((event) => event.sound === sound).length;

const strikesBy = (region: FakeRegion, eid: string) =>
  region.eventsOfType("attack").filter(({ origin }) => origin === eid);

const wounds = (region: FakeRegion, { eid }: DeathWaker): number =>
  region
    .eventsOfType("particles")
    .filter(({ macro, on }) => macro === "deathwakersquish" && on === eid)
    .length;

const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): number => Math.hypot(a.x - b.x, a.y - b.y);

describe("DeathWaker", () => {
  it("describes itself for the client", () => {
    const waker = makeWaker(new FakeRegion());
    assert.deepStrictEqual(waker.describe(), {
      proto: "avatar",
      image: "death_waker",
      speed: 0.0035,
      movement: null,
    });
    assert.strictEqual(waker.faction, Faction.undead);
    assert.strictEqual(waker.inspect(), waker.inspect());
  });

  it("squishes when hurt, takes fourteen blows, and leaves nothing", () => {
    const region = new FakeRegion();
    const waker = makeWaker(region);
    for (let blow = 1; blow <= 14; blow++) {
      assert.ok(region.has(waker.eid), `dead before blow ${blow}`);
      region.strike("p1", waker);
      region.tick();
      assert.strictEqual(wounds(region, waker), blow);
    }
    assert.ok(!region.has(waker.eid));
    assert.deepStrictEqual(region.items, []);
  });

  it("gurgles every 6 to 12 seconds", () => {
    const region = new FakeRegion();
    makeWaker(region);
    let last = 0;
    for (let gurgles = 1; gurgles <= 30; gurgles++) {
      while (heard(region, "death_waker_gurgle") < gurgles) {
        region.tick();
        assert.ok(region.now - last <= 12_000 + TICK_MS, "it went quiet");
      }
      assert.ok(region.now - last >= 6_000, `after ${region.now - last}ms`);
      last = region.now;
    }
  });

  it("runs when hurt, and never hits back", () => {
    const region = new FakeRegion();
    const waker = makeWaker(region);
    const attacker = addPlayer(region, 51);

    region.strike(attacker.eid, waker);
    region.advance(2_500);

    assert.ok(
      distance(waker, attacker) > 5,
      `only got ${distance(waker, attacker)} away`,
    );
    assert.strictEqual(strikesBy(region, waker.eid).length, 0);
  });
});

describe("Summoning", () => {
  it("does not happen without a player, whoever else is about", () => {
    for (let seed = 0; seed < 5; seed++) {
      const region = new FakeRegion({ seed });
      const waker = makeWaker(region);
      region.place(new Sheep(region), 53, 50);
      region.addDummy({ eid: "s1", type: EntityType.soldier, x: 47, y: 50 });

      region.advance(2 * 60_000);

      assert.deepStrictEqual(region.spawned, []);
      assert.deepStrictEqual(shakes(region, waker), []);
    }
  });

  it("waits for a player to come into view, and stops once they go", () => {
    const { region, waker, player } = makeScene();
    // Vision reaches 20 tiles.
    player.x = 80;
    region.advance(60_000);
    assert.deepStrictEqual(shakes(region, waker), []);

    player.x = 62;
    advanceUntil(region, waker, true);
    advanceUntil(region, waker, false);
    const raised = region.spawned.length;
    assert.ok(raised > 0);

    player.x = 80;
    region.advance(60_000);
    assert.strictEqual(region.spawned.length, raised);
    assert.strictEqual(shakes(region, waker).length, 2);
  });

  it("stops it where it is, to shake for 2.5 seconds first", () => {
    let interrupted = 0;
    const RUNS = 20;
    for (let seed = 0; seed < RUNS; seed++) {
      const { region, waker } = makeScene({ seed });
      let wasMoving = false;
      while (!isShaking(waker)) {
        wasMoving = waker.movement.moving;
        region.tick();
      }
      interrupted += wasMoving ? 1 : 0;

      const startedAt = region.now;
      const { x, y } = waker;
      assert.deepStrictEqual(shakes(region, waker), [{ movement: "shake" }]);
      // Whoever turns up now has missed the announcement.
      assert.strictEqual(waker.snapshot().movement, "shake");

      while (region.now < startedAt + SHAKE_MS - TICK_MS) {
        region.tick();
        assert.ok(isShaking(waker));
        assert.ok(!waker.movement.moving);
        assert.deepStrictEqual([waker.x, waker.y], [x, y]);
        assert.strictEqual(region.spawned.length, 0);
      }

      region.tick();
      assert.ok(!isShaking(waker));
      assert.deepStrictEqual(shakes(region, waker).slice(1), [
        { movement: null },
      ]);
      assert.ok(region.spawned.length > 0);

      // At any point, and not just at the end of it: the pen is small enough
      // to have turned it back to the very same spot by then.
      let strayed = 0;
      for (const until = region.now + 1_000; region.now < until;) {
        region.tick();
        strayed = Math.max(strayed, distance(waker, { x, y }));
      }
      assert.ok(strayed > 0, "expected it to move on");
    }
    assert.ok(
      interrupted > 0 && interrupted < RUNS,
      "expected to catch it both moving and at rest",
    );
  });

  it("can be heard from the first shake on, and does not gurgle as well", () => {
    const { region, waker } = makeScene();
    for (let i = 1; i <= 50; i++) {
      advanceUntil(region, waker, true);
      assert.strictEqual(heard(region, "death_waker_summon"), i);
      const gurgles = heard(region, "death_waker_gurgle");
      advanceUntil(region, waker, false);
      assert.strictEqual(heard(region, "death_waker_gurgle"), gurgles);
      assert.strictEqual(heard(region, "death_waker_summon"), i);
      region.spawned.forEach(({ eid }) => region.removeDummy(eid));
    }
    assert.ok(heard(region, "death_waker_gurgle") > 0);
  });

  it("comes around again within ten seconds", () => {
    const { region, waker } = makeScene();
    for (let i = 0; i < 50; i++) {
      // Fails the test itself if it takes any longer.
      advanceUntil(region, waker, true);
      advanceUntil(region, waker, false);
      region.spawned.forEach(({ eid }) => region.removeDummy(eid));
    }
  });

  it("raises one to three zombies, in different spots nearby", () => {
    const { region, waker } = makeScene();
    // Solid ground to one side, which nothing may appear in.
    region.hitmap.fillArea(50, 47, 4, 3);
    const counts = new Set<number>();
    const offsets: number[] = [];

    for (let i = 0; i < 100; i++) {
      advanceUntil(region, waker, true);
      const before = region.spawned.length;
      // Where it stands to do it. It is off again the moment it is done.
      const from = { x: waker.x, y: waker.y };
      advanceUntil(region, waker, false);
      const raised = region.spawned.slice(before);
      counts.add(raised.length);

      for (const { eid, type, x, y } of raised) {
        assert.strictEqual(type, EntityType.zombie);
        assert.ok(region.hitmap.fits(x, y, 1, 1), `in a wall at ${x}, ${y}`);
        offsets.push(x - from.x, y - from.y);
        region.removeDummy(eid);
      }
      const spots = new Set(raised.map(({ x, y }) => `${x} ${y}`));
      assert.strictEqual(spots.size, raised.length, "one on top of another");
    }

    assert.deepStrictEqual([...counts].sort(), [1, 2, 3]);
    assert.ok(Math.max(...offsets) <= 5 && Math.min(...offsets) >= -5);
    assert.ok(Math.max(...offsets) > 4 && Math.min(...offsets) < -4);
  });

  it("comes to nothing if there is no room for anyone", () => {
    const { region, waker } = makeScene();
    region.hitmap.fillArea(0, 0, region.width, region.height);

    region.advance(60_000);

    assert.ok(shakes(region, waker).length > 4, "expected it to keep trying");
    assert.deepStrictEqual(region.spawned, []);
  });

  it("never has more than six about, however long the player stays", () => {
    for (let seed = 0; seed < 5; seed++) {
      const { region, waker } = makeScene({ seed });
      region.advance(60_000);
      assert.strictEqual(broodSize(region), MAX_BROOD);

      // With no room for more, it does not go through the motions either.
      advanceUntil(region, waker, false);
      const shaken = shakes(region, waker).length;
      region.advance(10 * 60_000);
      assert.strictEqual(region.spawned.length, MAX_BROOD);
      assert.strictEqual(shakes(region, waker).length, shaken);
    }
  });

  it("replaces the ones that are killed, up to the same limit", () => {
    const { region } = makeScene();
    region.advance(60_000);
    for (const { eid } of region.spawned.slice(0, 4)) {
      region.removeDummy(eid);
    }
    assert.strictEqual(broodSize(region), MAX_BROOD - 4);

    region.advance(60_000);

    assert.strictEqual(broodSize(region), MAX_BROOD);
    assert.strictEqual(region.spawned.length, MAX_BROOD + 4);
  });

  it("goes ahead on the run if it is hurt halfway through", () => {
    const region = new FakeRegion();
    const waker = makeWaker(region);
    const player = addPlayer(region, 60);
    advanceUntil(region, waker, true);
    const { x, y } = waker;
    [player.x, player.y] = [x + 1, y];
    region.strike(player.eid, waker);

    region.advance(1_000);
    assert.ok(isShaking(waker));
    assert.ok(distance(waker, { x, y }) > 1, "expected it to run");

    region.advance(1_500);
    assert.ok(!isShaking(waker));
    assert.ok(region.spawned.length > 0);
  });

  it("goes back to wandering if whoever hurt it leaves halfway through", () => {
    const { region, waker, player } = makeScene();
    advanceUntil(region, waker, true);
    region.strike(player.eid, waker);
    region.advance(500);
    region.removeDummy(player.eid);
    region.advance(200);
    assert.ok(isShaking(waker));
    assert.ok(!waker.movement.moving, "expected it to stand and shake");

    advanceUntil(region, waker, false);
    const { x, y } = waker;
    region.advance(5_000);
    assert.ok(distance(waker, { x, y }) > 0, "expected it to move on");
  });

  it("dies with the summoner", () => {
    const { region, waker, player } = makeScene();
    advanceUntil(region, waker, true);
    for (let blow = 0; blow < 14; blow++) {
      region.strike(player.eid, waker);
    }
    region.advance(20_000);
    assert.ok(!region.has(waker.eid));
    assert.deepStrictEqual(region.spawned, []);
  });
});

describe("DeathWaker among zombies", () => {
  it("leaves them alone, and is left alone", () => {
    const region = new FakeRegion();
    const waker = makeWaker(region);
    const zombies = [48, 49, 51, 52].map((x) =>
      region.place(new Zombie(region), x, 50),
    );

    region.advance(2 * 60_000);

    assert.strictEqual(region.eventsOfType("attack").length, 0);
    assert.ok([waker, ...zombies].every(({ eid }) => region.has(eid)));
  });

  it("sets its zombies on the player, not on itself", () => {
    const { region, waker, player } = makeScene();
    region.canSpawn(EntityType.zombie, () => new Zombie(region));

    region.advance(2 * 60_000);

    const struck = region.spawned.filter(
      ({ eid }) => strikesBy(region, eid).length > 0,
    );
    assert.ok(struck.length > 0, "expected them to go for the player");
    // The player is nowhere near it, so any blow that landed was meant to.
    assert.strictEqual(wounds(region, waker), 0);
    assert.strictEqual(strikesBy(region, waker.eid).length, 0);
    assert.ok(region.has(player.eid));
  });

  it("runs from a zombie that hits it, without hitting back", () => {
    const region = new FakeRegion();
    const waker = makeWaker(region);
    const zombie = region.addDummy({
      eid: "z1",
      type: EntityType.zombie,
      faction: Faction.undead,
      x: 51,
      y: 50,
    });
    region.strike(zombie.eid, waker);

    region.advance(2_500);

    assert.strictEqual(wounds(region, waker), 1);
    assert.ok(distance(waker, zombie) > 5, "expected it to run");
    assert.strictEqual(strikesBy(region, waker.eid).length, 0);
  });
});
