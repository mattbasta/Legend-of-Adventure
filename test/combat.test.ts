import { describe, it } from "node:test";
import * as assert from "assert";

import { CLAWS, FANGS, SOLDIER_WEAPON } from "../src/entities/constants.ts";
import { DeathWaker } from "../src/entities/species/deathWaker.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { Soldier } from "../src/entities/species/soldier.ts";
import { Wolf } from "../src/entities/species/wolf.ts";
import { Zombie } from "../src/entities/species/zombie.ts";
import type { SpeciesTraits } from "../src/entities/types.ts";
import { middleOf } from "../src/geometry.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Two blows kill an ordinary sheep, so one that lives to run from two
 * attackers has to be made of sterner stuff.
 */
class HardySheep extends Sheep {
  protected override getTraits(): SpeciesTraits {
    return { ...super.getTraits(), health: 100 };
  }
}

/** A sheep in the open, struck in the same tick from each of these spots. */
function struckFrom(...spots: ReadonlyArray<readonly [x: number, y: number]>) {
  const region = new FakeRegion();
  const sheep = region.place(new HardySheep(region), 50, 50);
  const attackers = spots.map(([x, y], i) =>
    region.addDummy({ eid: `p${i}`, type: EntityType.player, x, y }),
  );
  for (const { eid } of attackers) {
    region.strike(eid, sheep);
  }
  region.tick();
  return { region, sheep, attackers };
}

const heading = (region: FakeRegion, sheep: Sheep) =>
  region.locationUpdates(sheep.eid).at(-1)?.velocity;

describe("fleeing", () => {
  it("gets away from two attackers at once", () => {
    // One to the west and one to the north. Running from either alone leads
    // straight past the other's side; running from both leads south-east.
    for (const spots of [
      [
        [49, 50],
        [50, 49],
      ],
      [
        [50, 49],
        [49, 50],
      ],
    ] as const) {
      const { region, sheep } = struckFrom(...spots);

      assert.deepStrictEqual(heading(region, sheep), [1, 1]);
      region.advance(3000);
      assert.ok(sheep.x > 51 && sheep.y > 51, `at ${sheep.x}, ${sheep.y}`);
    }
  });

  it("still fears the first attacker when a second one strikes later", () => {
    const { region, sheep } = struckFrom([45, 50]);
    region.advance(1000);
    assert.deepStrictEqual(heading(region, sheep), [1, 0]);

    region.addDummy({ eid: "north", type: EntityType.player, x: 51, y: 45 });
    region.strike("north", sheep);
    region.tick();
    assert.deepStrictEqual(heading(region, sheep), [1, 1]);
  });

  it("minds a distant attacker for as long as a near one keeps it running", () => {
    const { region, sheep, attackers } = struckFrom([49, 50], [50, 49]);
    const [west, north] = attackers as [
      (typeof attackers)[number],
      (typeof attackers)[number],
    ];

    // The northerner falls far behind while the westerner keeps up.
    north.y = sheep.y - 16;
    west.x = sheep.x - 2;
    region.advance(1000);

    assert.deepStrictEqual(
      heading(region, sheep),
      [1, 1],
      "expected it not to turn back towards the one out of range",
    );
  });

  it("takes every blow landed in one tick", () => {
    const region = new FakeRegion();
    const sheep = region.place(new Sheep(region), 50, 50);
    region.strike("p1", sheep);
    region.strike("p2", sheep);
    region.tick();

    assert.strictEqual(region.eventsOfType("entityDied").length, 1);
    assert.ok(!region.has(sheep.eid));
  });

  it("stops once nobody is close enough to matter", () => {
    const { region, sheep, attackers } = struckFrom([49, 50], [50, 49]);
    for (const attacker of attackers) {
      attacker.x = attacker.y = 5;
    }
    assert.ok(distance(sheep, attackers[0]!) > 15);
    region.tick();
    const fled = region.locationUpdates(sheep.eid).length;
    // From here on it drifts, which means pausing.
    region.advance(5000);
    const since = region.locationUpdates(sheep.eid).slice(fled);
    assert.ok(since.some(({ movement }) => movement === null));
  });
});

describe("wolves", () => {
  it("run down a sheep, then go back to drifting", () => {
    const region = new FakeRegion();
    const wolf = region.place(new Wolf(region), 50, 50);
    const sheep = region.place(new Sheep(region), 60, 50);

    region.advance(15_000);
    assert.ok(!region.has(sheep.eid), "expected the sheep to be caught");
    assert.ok(region.has(wolf.eid));

    // Whatever meat there is lies at its feet, and is not worth attacking.
    const strikes = region.eventsOfType("attack").length;
    const moves = region.locationUpdates(wolf.eid).length;
    region.advance(15_000);
    assert.strictEqual(region.eventsOfType("attack").length, strikes);
    assert.ok(region.locationUpdates(wolf.eid).length > moves + 3);
  });

  it("leave each other alone, however close", () => {
    const region = new FakeRegion();
    const wolves = [49, 50, 51].map((x) =>
      region.place(new Wolf(region), x, 50),
    );

    region.advance(60_000);

    assert.deepStrictEqual(region.eventsOfType("attack"), []);
    assert.ok(wolves.every(({ eid }) => region.has(eid)));
  });

  it("have it out when one bites the other, but not to the death", () => {
    const region = new FakeRegion();
    const wolves = [50, 51].map((x) => region.place(new Wolf(region), x, 50));
    const bites = () => region.eventsOfType("attack").length;
    region.strike(wolves[1]!.eid, wolves[0]!, FANGS);

    region.advance(20_000);
    const fought = bites();
    assert.ok(fought > 1, "expected the other to bite back");
    region.advance(60_000);
    assert.strictEqual(bites(), fought, "expected them to have made up");
    assert.ok(wolves.every(({ eid }) => region.has(eid)));
  });
});

describe("a blow", () => {
  /** Whether one aimed at (50, 50) hurts a bystander this far from there. */
  const catches = (
    Bystander: typeof Wolf | typeof Zombie | typeof HardySheep,
    weapon: string,
    dx: number,
    dy: number,
  ): boolean => {
    const region = new FakeRegion();
    const bystander = region.place(new Bystander(region), 50 + dx, 50 + dy);
    const aimedAt = middleOf({ x: 50, y: 50, width: 1, height: 1 });
    region.strike("somebody", aimedAt, weapon);
    region.tick();
    return !bystander.vitals.full;
  };

  for (const [who, Bystander, what, weapon, leeway] of [
    ["a wolf", Wolf, "fangs", FANGS, 0.25],
    ["a wolf", Wolf, "claws", CLAWS, 0.5],
    ["a wolf", Wolf, "a sword", "wsw.plain.3", 0.5],
    ["a zombie", Zombie, "claws", CLAWS, 0],
    ["a zombie", Zombie, "a soldier's weapon", SOLDIER_WEAPON, 0.5],
    ["a zombie", Zombie, "bare hands", "null", 0.5],
    ["a sheep", HardySheep, "fangs", FANGS, 0.5],
    ["a sheep", HardySheep, "claws", CLAWS, 0.5],
  ] as const) {
    it(`from ${what} catches ${who} up to ${leeway} tiles away`, () => {
      // Its own edge is half a tile from its middle.
      const near = 0.5 + leeway - 0.05;
      const far = 0.5 + leeway + 0.05;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const where = `${dx},${dy}`;
        assert.ok(catches(Bystander, weapon, dx * near, dy * near), where);
        assert.ok(!catches(Bystander, weapon, dx * far, dy * far), where);
      }
    });
  }

  for (const [who, Victim, sound] of [
    ["a sheep", Sheep, "sheep_hurt"],
    ["a wolf", Wolf, "wolf_hurt"],
    ["a zombie", Zombie, "zombie_hurt"],
    ["a death waker", DeathWaker, "death_waker_hurt"],
    ["a soldier", Soldier, "hit_grunt"],
  ] as const) {
    it(`hurts ${who}, and one can hear which it is`, () => {
      const region = new FakeRegion();
      const victim = region.place(new Victim(region), 50, 50);
      region.strike("somebody", victim);
      region.tick();
      assert.deepStrictEqual(
        region.eventsOfType("sound").map((event) => event.sound),
        [sound],
      );
    });
  }

  it("lands on prey that is running, whichever of the two moves first", () => {
    /** Runs back and forth as fast as a player does, and lives through it. */
    class Runner extends HardySheep {
      protected override getTraits(): SpeciesTraits {
        const traits = super.getTraits();
        return { ...traits, health: 10_000, speed: 0.0075 };
      }
    }
    for (const Hunter of [Wolf, Zombie]) {
      for (const preyFirst of [true, false]) {
        const region = new FakeRegion();
        const placeHunter = () => region.place(new Hunter(region), 55, 50);
        if (!preyFirst) {
          placeHunter();
        }
        const prey = region.place(new Runner(region), 50, 50);
        prey.behavior.decide = () => {};
        if (preyFirst) {
          placeHunter();
        }
        for (let i = 0; i < 300; i++) {
          prey.movement.start(i % 4 < 2 ? 1 : -1, 0);
          region.tick();
        }
        const bites = region.eventsOfType("attack").length;
        const landed = (prey.vitals.max - prey.vitals.health) / 10;
        assert.ok(bites >= 15, `only ${bites} bites`);
        assert.ok(landed >= bites - 1, `${landed} of ${bites} landed`);
      }
    }
  });

  it("from one side does not catch the hunter on the other", () => {
    // Two on either side of their prey, as close as they get.
    for (const Hunter of [Wolf, Zombie]) {
      for (let seed = 0; seed < 20; seed++) {
        const region = new FakeRegion({ seed });
        const pack = [44, 56].map((x) =>
          region.place(new Hunter(region), x, 50),
        );
        region.addDummy({ eid: "p1", type: EntityType.player, x: 50, y: 50 });
        region.advance(30_000);
        assert.ok(region.eventsOfType("attack").length > 20);
        assert.ok(pack.every(({ vitals }) => vitals.full));
      }
    }
  });
});
