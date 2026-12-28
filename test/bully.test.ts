import { describe, it } from "node:test";
import * as assert from "assert";

import { HURT_DISTANCE } from "../src/entities/constants.ts";
import { Bully } from "../src/entities/species/bully.ts";
import { Child } from "../src/entities/species/child.ts";
import type { Point } from "../src/entities/types.ts";
import { EventType } from "../src/events.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

const makeBully = (region: FakeRegion, x = 50, y = 50): Bully =>
  region.place(new Bully(region), x, y);

/** A child who stands there and takes it, for the bully to go after. */
const addChild = (region: FakeRegion, x: number, y: number) =>
  region.addDummy({ eid: "child", type: EntityType.child, x, y });

const addPlayer = (region: FakeRegion, x: number, y: number) =>
  region.addDummy({ eid: "p1", type: EntityType.player, x, y });

const strikes = (region: FakeRegion) =>
  region.eventsOfType(EventType.DIRECT_ATTACK);

/** Everything an entity did that only the hurt do. */
const cries = (region: FakeRegion, eid: string) =>
  region.broadcasts.filter(
    ({ type, origin }) =>
      origin?.eid === eid &&
      (type === EventType.PARTICLE_MACRO || type === EventType.SOUND),
  );

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe("Bully", () => {
  it("describes itself for the client, and keeps its weapon to itself", () => {
    const bully = makeBully(new FakeRegion());
    assert.deepStrictEqual(bully.describe(), {
      proto: "avatar",
      image: "bully",
      speed: 0.0035,
      nametag: "Timmy the Bully",
    });
    assert.doesNotMatch(bully.toString(), /wsp/);
  });

  it("goes after a child it sees, and tickles it once within reach", () => {
    for (const [x, y] of [
      [60, 50],
      [44, 43],
      [50, 62],
    ] as const) {
      const region = new FakeRegion();
      const bully = makeBully(region);
      const child = addChild(region, x, y);

      while (strikes(region).length === 0) {
        region.tick();
        assert.ok(region.now < 10_000, "expected it to arrive within 10s");
        assert.strictEqual(
          strikes(region).length > 0,
          distance(bully, child) <= HURT_DISTANCE,
          `at ${distance(bully, child)} tiles`,
        );
      }
      assert.strictEqual(strikes(region)[0]!.origin?.eid, bully.eid);
      assert.strictEqual(
        strikes(region)[0]!.body,
        `${x + 0.5} ${y - 0.5} wsp.tickle`,
      );
    }
  });

  it("picks on nobody but children", () => {
    const others = Object.values(EntityType).filter(
      (type) => type !== EntityType.child,
    );
    for (const type of others) {
      const region = new FakeRegion();
      makeBully(region);
      region.addDummy({ eid: type, type, x: 50.5, y: 50 });
      region.advance(10_000);
      assert.deepStrictEqual(strikes(region), [], type);
    }
  });

  it("never hurts the child it catches", () => {
    // A pen too small to get away in.
    const region = new FakeRegion({ width: 12, height: 12 });
    const bully = makeBully(region, 3, 6);
    const child = region.place(new Child(region), 9, 6);
    region.advance(60_000);

    const landed = strikes(region).length;
    assert.ok(landed > 20, `only ${landed} tickles in a minute`);
    assert.ok(strikes(region).every(({ origin }) => origin?.eid === bully.eid));

    assert.ok(region.has(child.eid));
    assert.strictEqual(child.vitals.health, child.vitals.max);
    assert.deepStrictEqual(cries(region, child.eid), []);
  });

  it("breaks off and runs when somebody hurts it", () => {
    const region = new FakeRegion();
    const bully = makeBully(region);
    addChild(region, 60, 50);
    region.advance(1000);
    assert.ok(bully.x > 52, "expected it to be after the child");

    // Between the two of them, so running means leaving the child behind.
    const player = addPlayer(region, bully.x + 1, 50);
    region.strike(player.eid, bully);
    region.advance(3000);

    assert.strictEqual(bully.vitals.health, 90);
    assert.strictEqual(cries(region, bully.eid).length, 2, "blood and a grunt");
    assert.ok(distance(bully, player) > 7, "expected it to have run");
  });

  it("does not turn back for a child until it has got away", () => {
    for (let seed = 0; seed < 10; seed++) {
      const region = new FakeRegion({ seed });
      const bully = makeBully(region);
      const player = addPlayer(region, 49, 50);
      region.strike(player.eid, bully);
      region.tick();

      // Beside its attacker the whole time, and always in plain sight.
      const child = addChild(region, 48, 50);
      region.advance(2500);
      assert.ok(distance(bully, player) > 7, `seed ${seed}: it turned back`);
      assert.ok(strikes(region).every(({ origin }) => origin?.eid === "p1"));

      // With nobody left to fear, it takes up where it left off.
      region.removeDummy(player.eid);
      region.advance(15_000);
      assert.ok(distance(bully, child) <= HURT_DISTANCE, `seed ${seed}`);
    }
  });

  it("survives nine blows and not the tenth", () => {
    const region = new FakeRegion();
    const bully = makeBully(region);
    for (let blow = 1; blow <= 10; blow++) {
      assert.ok(region.has(bully.eid), `dead before blow ${blow}`);
      region.strike("p1", bully);
      region.tick();
    }
    assert.ok(!region.has(bully.eid));
    assert.deepStrictEqual(region.items, [], "it has nothing to drop");
  });
});
