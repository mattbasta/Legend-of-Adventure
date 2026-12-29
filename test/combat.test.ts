import { describe, it } from "node:test";
import * as assert from "assert";

import { Sheep } from "../src/entities/species/sheep.ts";
import { Wolf } from "../src/entities/species/wolf.ts";
import type { SpeciesTraits } from "../src/entities/types.ts";
import { EventType } from "../src/events.ts";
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

/** Tough enough not to run from a fight before it is over. */
class HardyWolf extends Wolf {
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

    assert.strictEqual(region.eventsOfType(EventType.DEATH).length, 1);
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
    const strikes = region.eventsOfType(EventType.DIRECT_ATTACK).length;
    const moves = region.locationUpdates(wolf.eid).length;
    region.advance(15_000);
    assert.strictEqual(
      region.eventsOfType(EventType.DIRECT_ATTACK).length,
      strikes,
    );
    assert.ok(region.locationUpdates(wolf.eid).length > moves + 3);
  });

  it("leave each other alone, however close", () => {
    const region = new FakeRegion();
    const wolves = [49, 50, 51].map((x) =>
      region.place(new Wolf(region), x, 50),
    );

    region.advance(60_000);

    assert.deepStrictEqual(region.eventsOfType(EventType.DIRECT_ATTACK), []);
    assert.ok(wolves.every(({ eid }) => region.has(eid)));
  });

  it("can catch a bystander on any side of what they bite", () => {
    for (const [dx, dy] of [
      [0.9, 0],
      [-0.9, 0],
      [0, 0.9],
      [0, -0.9],
    ] as const) {
      const region = new FakeRegion();
      const wolf = region.place(new Wolf(region), 50, 50);
      region.addDummy({ eid: "p1", type: EntityType.player, x: 50, y: 50 });
      const bystander = region.place(new HardyWolf(region), 50 + dx, 50 + dy);
      // Too far gone to bite anyone itself.
      bystander.tick = () => {};
      region.tick();

      const [bite] = region.eventsOfType(EventType.DIRECT_ATTACK);
      assert.strictEqual(bite?.origin?.eid, wolf.eid);
      const [x, y] = bite.body.split(" ").map(Number);
      const blow = { damage: 10, weapon: null };
      assert.ok(
        bystander.hitsMe({ source: wolf.eid, x: x!, y: y!, blow }),
        `missed one at ${dx},${dy}`,
      );
    }
  });

  it("fight over prey when one catches the other, but not to the death", () => {
    const region = new FakeRegion();
    const wolves = [44, 56].map((x) =>
      region.place(new HardyWolf(region), x, 50),
    );
    const prey = region.addDummy({
      eid: "p1",
      type: EntityType.player,
      x: 50,
      y: 50,
    });

    // Neither was after the other, so the first wound was an accident.
    while (wolves.every(({ vitals }) => vitals.health === 100)) {
      region.tick();
      assert.ok(region.now < 30_000, "expected a bite to go astray");
    }

    // With nothing else left to bite, what follows is on purpose.
    region.removeDummy(prey.eid);
    const accidents = region.eventsOfType(EventType.DIRECT_ATTACK).length;
    region.advance(20_000);
    const blows = region.eventsOfType(EventType.DIRECT_ATTACK).length;
    assert.ok(blows > accidents, "expected them to have it out");
    region.advance(60_000);
    assert.strictEqual(
      region.eventsOfType(EventType.DIRECT_ATTACK).length,
      blows,
      "expected them to have made up",
    );
    assert.ok(wolves.every(({ eid }) => region.has(eid)));
  });
});
