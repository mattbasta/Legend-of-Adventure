import { describe, it } from "node:test";
import * as assert from "assert";

import {
  CLAWS,
  FANGS,
  SOLDIER_WEAPON,
  TICKLING_FINGERS,
} from "../src/entities/constants.ts";
import { cooldownOf, damageOf } from "../src/entities/entity.ts";
import { checkItemCode, Item } from "../src/entities/item.ts";
import { Chest } from "../src/entities/props/chest.ts";
import { Pot } from "../src/entities/props/pot.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

/** A sheep, and somebody just west of it who has yet to do anything. */
function pasture() {
  const region = new FakeRegion();
  const sheep = region.place(new Sheep(region), 50, 50);
  const p1 = region.addDummy({
    eid: "p1",
    type: EntityType.player,
    x: 49,
    y: 50,
  });
  return { region, sheep, p1 };
}

describe("damageOf", () => {
  it("is nothing for tickling fingers, and the same for all else", () => {
    assert.strictEqual(damageOf(TICKLING_FINGERS), 0);
    for (const weapon of [null, SOLDIER_WEAPON, "wsw.plain.1", "f5"]) {
      assert.strictEqual(damageOf(weapon), 10, String(weapon));
    }
  });
});

describe("cooldownOf", () => {
  it("is twice as long for creatures as for what players swing", () => {
    for (const weapon of [
      null,
      SOLDIER_WEAPON,
      TICKLING_FINGERS,
      FANGS,
      CLAWS,
    ]) {
      assert.strictEqual(cooldownOf(weapon), 1_500, String(weapon));
    }
    for (const weapon of ["wsw.plain.1", "wax.ancie.12"]) {
      assert.strictEqual(cooldownOf(weapon), 750, weapon);
    }
  });
});

describe("a tickle", () => {
  it("does no damage and shows none, however often it lands", () => {
    const { region, sheep, p1 } = pasture();
    // A sheep has health for two ordinary blows.
    for (let i = 0; i < 20; i++) {
      region.strike(p1.eid, sheep, TICKLING_FINGERS);
      region.tick();
    }
    assert.ok(region.has(sheep.eid));
    assert.strictEqual(sheep.vitals.health, sheep.vitals.max);
    assert.deepStrictEqual(region.eventsOfType("particles"), []);
    assert.deepStrictEqual(region.eventsOfType("sound"), []);
  });

  it("is still an outrage: the victim runs from it", () => {
    const { region, sheep, p1 } = pasture();
    region.strike(p1.eid, sheep, TICKLING_FINGERS);
    region.tick();
    assert.deepStrictEqual(
      region.locationUpdates(sheep.eid).at(-1)?.velocity,
      [1, 0],
    );
  });

  it("does not break a pot or empty a chest", () => {
    const region = new FakeRegion();
    const pot = region.place(new Pot(region, 0), 50, 50);
    const chest = region.place(new Chest(region), 60, 50);
    chest.give("f5");

    for (const prop of [pot, chest]) {
      region.strike("p1", prop, TICKLING_FINGERS);
      region.tick();
      assert.ok(region.has(prop.eid), prop.type);
    }
    assert.deepStrictEqual(region.items, []);

    // They were within reach, and break when they are really hit.
    for (const prop of [pot, chest]) {
      region.strike("p1", prop);
      region.tick();
      assert.ok(!region.has(prop.eid), prop.type);
    }
  });
});

describe("weapons that are not items", () => {
  for (const code of [TICKLING_FINGERS, SOLDIER_WEAPON]) {
    it(`cannot be dropped, stored, hidden or given away: ${code}`, () => {
      const region = new FakeRegion();
      // `/giv` goes by this check too.
      assert.throws(() => checkItemCode(code), /invalid item code/);
      assert.throws(() => Item.drop(region, code, 50, 50));
      assert.throws(() => new Chest(region).give(code));
      assert.throws(() => new Pot(region, 0).hide({ item: code }));
    });
  }
});
