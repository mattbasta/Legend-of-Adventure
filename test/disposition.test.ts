import { describe, it } from "node:test";
import * as assert from "assert";

import { Bullying } from "../src/entities/components/dispositions/bullying.ts";
import { Hostile } from "../src/entities/components/dispositions/hostile.ts";
import { Skittish } from "../src/entities/components/dispositions/skittish.ts";
import { chasing } from "../src/entities/components/mood.ts";
import type { Sighting } from "../src/entities/types.ts";
import { EntityType, everyoneBut, UNDEAD_TYPES } from "../src/types.ts";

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
      const hunter = new Hostile(everyoneBut(new Set()));
      assert.strictEqual(hunter.regards(sighting(type)), null);
    });
  }

  it("hunts everyone but the types it was told to spare", () => {
    const hunter = new Hostile(everyoneBut(UNDEAD_TYPES));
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

  it("hunts nothing it was not told to", () => {
    const hunter = new Hostile(new Set([EntityType.wolf]));
    const hunted = Object.values(EntityType).filter(
      (type) => hunter.regards(sighting(type)) !== null,
    );
    assert.deepStrictEqual(hunted, [EntityType.wolf]);
  });

  it("still retaliates against a type it does not hunt", () => {
    const wolf = new Hostile(everyoneBut(new Set([EntityType.wolf])));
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
