import { describe, it } from "node:test";
import * as assert from "assert";

import { Bullying } from "../src/entities/components/dispositions/bullying.ts";
import { Hostile } from "../src/entities/components/dispositions/hostile.ts";
import { Skittish } from "../src/entities/components/dispositions/skittish.ts";
import { chasing } from "../src/entities/components/mood.ts";
import { Faction, type Sighting } from "../src/entities/types.ts";
import { EntityType } from "../src/types.ts";

const INANIMATE: readonly EntityType[] = [
  EntityType.chest,
  EntityType.item,
  EntityType.pot,
];

const sighting = (
  type: EntityType,
  faction: Faction | null = null,
): Sighting => ({ eid: "seen", type, faction, x: 1, y: 0, distance: 1 });

describe("Hostile", () => {
  for (const [name, disposition] of [
    ["without a faction", new Hostile()],
    ["with a faction", new Hostile(Faction.undead)],
  ] as const) {
    for (const type of INANIMATE) {
      it(`${name}, ignores: ${type}`, () => {
        assert.strictEqual(disposition.regards(sighting(type)), null);
      });
    }

    it(`${name}, hunts every living type`, () => {
      const living = Object.values(EntityType).filter(
        (type) => !INANIMATE.includes(type),
      );
      for (const type of living) {
        assert.deepStrictEqual(
          disposition.regards(sighting(type)),
          chasing("seen"),
          type,
        );
      }
    });
  }

  it("spares its own faction but still retaliates against it", () => {
    const zombie = new Hostile(Faction.undead);
    const ally = sighting(EntityType.zombie, Faction.undead);
    assert.strictEqual(zombie.regards(ally), null);
    assert.deepStrictEqual(zombie.threatened(ally.eid), chasing(ally.eid));
  });
});

describe("single-species dispositions", () => {
  it("ignore props without needing a filter of their own", () => {
    for (const type of INANIMATE) {
      for (const disposition of [
        new Bullying(EntityType.child),
        new Skittish(EntityType.bully),
      ]) {
        assert.strictEqual(disposition.regards(sighting(type)), null);
      }
    }
  });
});
