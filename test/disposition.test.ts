import { describe, it } from "node:test";
import * as assert from "assert";

import { Bullying } from "../src/entities/components/dispositions/bullying.ts";
import { Hostile } from "../src/entities/components/dispositions/hostile.ts";
import { Skittish } from "../src/entities/components/dispositions/skittish.ts";
import { chasing } from "../src/entities/components/mood.ts";
import type { Sighting } from "../src/entities/types.ts";
import { EntityType, UNDEAD_TYPES } from "../src/types.ts";

const INANIMATE: readonly EntityType[] = [
  EntityType.chest,
  EntityType.item,
  EntityType.pot,
];

const sighting = (type: EntityType): Sighting => ({
  eid: "seen",
  type,
  faction: null,
  x: 1,
  y: 0,
  width: 1,
  height: 1,
  distance: 1,
});

describe("Hostile", () => {
  for (const type of INANIMATE) {
    it(`ignores: ${type}`, () => {
      assert.strictEqual(new Hostile(new Set()).regards(sighting(type)), null);
    });
  }

  it("hunts every living type but the ones it spares", () => {
    const hunter = new Hostile(UNDEAD_TYPES);
    const hunted = Object.values(EntityType).filter(
      (type) => hunter.regards(sighting(type)) !== null,
    );
    assert.deepStrictEqual(
      hunted,
      Object.values(EntityType).filter(
        (type) =>
          !INANIMATE.includes(type) &&
          type !== EntityType.zombie &&
          type !== EntityType.deathWaker,
      ),
    );
    assert.deepStrictEqual(
      hunter.regards(sighting(EntityType.player)),
      chasing("seen"),
    );
  });

  it("still retaliates against a type it spares", () => {
    const wolf = new Hostile(new Set([EntityType.wolf]));
    assert.strictEqual(wolf.regards(sighting(EntityType.wolf)), null);
    assert.deepStrictEqual(wolf.threatened("seen"), chasing("seen"));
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
