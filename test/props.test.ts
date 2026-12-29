import { describe, it } from "node:test";
import * as assert from "assert";

import { Hostile } from "../src/entities/components/dispositions/hostile.ts";
import { Chest } from "../src/entities/props/chest.ts";
import { Pot } from "../src/entities/props/pot.ts";
import { Sentient } from "../src/entities/sentient.ts";
import type { SpeciesTraits } from "../src/entities/types.ts";
import { Event, EventType } from "../src/events.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

/** Swings at a point and lets the region react to it. */
function strike(region: FakeRegion, x: number, y: number, weapon = "null") {
  region.broadcast(
    new Event(EventType.DIRECT_ATTACK, `${x} ${y} ${weapon}`, { eid: "p1" }),
  );
  region.tick();
}

/** Swings the way a player standing at a spot does: from their middle. */
const strikeFrom = (
  region: FakeRegion,
  x: number,
  y: number,
  weapon?: string,
) => strike(region, x + 0.5, y - 0.5, weapon);

const sounds = (region: FakeRegion) =>
  region.eventsOfType(EventType.SOUND).map((event) => event.body);

const codes = (region: FakeRegion) => region.items.map((item) => item.code);

describe("Chest", () => {
  function placeChest(...contents: string[]) {
    const region = new FakeRegion();
    const chest = region.place(new Chest(region), 50, 50);
    for (const code of contents) {
      assert.ok(chest.give(code));
    }
    return { region, chest };
  }

  it("gives up one item per blow, then breaks with the last", () => {
    const { region, chest } = placeChest("wsw.plain.1", "f5", "p2");

    strike(region, 50, 50);
    assert.deepStrictEqual(codes(region), ["wsw.plain.1"]);
    strike(region, 50, 50);
    assert.deepStrictEqual(codes(region), ["wsw.plain.1", "f5"]);
    assert.ok(region.has(chest.eid));
    assert.deepStrictEqual(sounds(region), []);

    strike(region, 50, 50);
    assert.deepStrictEqual(codes(region), ["wsw.plain.1", "f5", "p2"]);
    assert.ok(!region.has(chest.eid));
    assert.deepStrictEqual(sounds(region), ["chest_smash:50:50"]);

    strike(region, 50, 50);
    assert.strictEqual(region.items.length, 3, "nothing left to hit");
  });

  it("gives up stacked items one at a time too", () => {
    const { region, chest } = placeChest("f5", "f5");
    strike(region, 50, 50);
    assert.deepStrictEqual(codes(region), ["f5"]);
    assert.ok(region.has(chest.eid));
    strike(region, 50, 50);
    assert.deepStrictEqual(codes(region), ["f5", "f5"]);
    assert.ok(!region.has(chest.eid));
  });

  it("counts every blow landed within one tick", () => {
    const { region, chest } = placeChest("f1", "f2", "f3");
    const blow = new Event(EventType.DIRECT_ATTACK, "50 50 null", {
      eid: "p1",
    });
    region.broadcast(blow);
    region.broadcast(blow);
    region.tick();
    assert.deepStrictEqual(codes(region), ["f1", "f2"]);
    assert.ok(region.has(chest.eid));
  });

  it("drops items a tile in front of itself, not quite in a stack", () => {
    const { region } = placeChest("f1", "f2", "f3", "f4", "f5");
    for (let i = 0; i < 5; i++) {
      strike(region, 50, 50);
    }
    const { items } = region;
    assert.strictEqual(new Set(items.map((item) => item.x)).size, 5);
    for (const { x, y } of items) {
      assert.ok(Math.abs(x - 50) <= 0.05, `x: ${x}`);
      assert.strictEqual(y, 51);
    }
  });

  it("refuses to hold something that is not an item", () => {
    const { chest } = placeChest();
    assert.throws(() => chest.give("wsw.shiny.3"), /invalid item code/);
  });

  it("breaks at the first blow when empty", () => {
    const { region, chest } = placeChest();
    strike(region, 50, 50);
    assert.ok(!region.has(chest.eid));
    assert.deepStrictEqual(codes(region), []);
  });

  it("ignores blows that miss", () => {
    const { region, chest } = placeChest("f5");
    // The box spans 0.5 either side and 1.25 above and below.
    for (const [x, y] of [
      [49.45, 50],
      [51.55, 50],
      [50, 47.7],
      [50, 51.3],
    ] as const) {
      strike(region, x, y);
    }
    assert.ok(region.has(chest.eid));
    assert.deepStrictEqual(codes(region), []);
    strike(region, 51.45, 51.2);
    assert.deepStrictEqual(codes(region), ["f5"]);
  });

  it("can be hit from right beside it, above it and below it", () => {
    // As shops and houses place them, 0.75 into a solid tile: here (50, 50).
    for (const [side, x, y] of [
      ["left", 49, 51],
      ["right", 51, 51],
      ["above", 50, 50],
      ["below", 50, 52],
    ] as const) {
      const region = new FakeRegion();
      const chest = region.place(new Chest(region), 50, 50.75);
      strikeFrom(region, x, y);
      assert.ok(!region.has(chest.eid), side);
    }
  });

  it("cannot be hit from a tile further away", () => {
    const region = new FakeRegion();
    const chest = region.place(new Chest(region), 50, 50.75);
    for (const [x, y] of [
      [48, 51],
      [52, 51],
      [50, 48.95],
      [50, 53],
    ] as const) {
      strikeFrom(region, x, y);
    }
    assert.ok(region.has(chest.eid));
  });

  it("holds ten kinds of item and turns away the rest", () => {
    const { chest } = placeChest(
      ...Array.from({ length: 10 }, (_, i) => `f${i}`),
    );
    assert.strictEqual(chest.give("p1"), false);
    assert.strictEqual(chest.give("f1"), true, "stacks with what is there");
  });

  it("uses the client's chest prototype", () => {
    const { chest } = placeChest();
    assert.strictEqual(JSON.parse(`${chest}`).proto, "chest");
  });
});

const GUARD: SpeciesTraits = {
  health: 100,
  size: [1, 1],
  speed: 0.001,
  proto: "avatar",
  image: "soldier1",
  hurtParticle: "bloodspatter",
  // Provoked by being hit and by nothing else, so if it fights, it was hit.
  disposition: new Hostile(new Set()),
};

class Guard extends Sentient {
  override get type(): EntityType {
    return EntityType.soldier;
  }
  protected override getTraits(): SpeciesTraits {
    return GUARD;
  }
}

describe("Pot", () => {
  function placePot(variant = 0) {
    const region = new FakeRegion();
    const pot = region.place(new Pot(region, variant), 50, 50);
    return { region, pot };
  }

  it("breaks at the first blow, spilling its item where it stood", () => {
    const { region, pot } = placePot();
    pot.hide({ item: "f5" });
    strike(region, 50, 50);

    assert.ok(!region.has(pot.eid));
    assert.deepStrictEqual(sounds(region), ["pot_smash:50:50"]);
    const [item] = region.items;
    assert.strictEqual(item?.code, "f5");
    assert.deepStrictEqual([item.x, item.y], [50.275, 50]);
  });

  it("refuses to hide something that is not an item", () => {
    const { pot } = placePot();
    assert.throws(() => pot.hide({ item: "contraband" }), /invalid item code/);
  });

  it("breaks just the same when empty", () => {
    const { region, pot } = placePot();
    strike(region, 50, 50);
    assert.ok(!region.has(pot.eid));
    assert.deepStrictEqual(region.items, []);
    assert.deepStrictEqual(region.spawned, []);
  });

  it("sounds like a chest when it is made of wood", () => {
    const { region } = placePot(2);
    strike(region, 50, 50);
    assert.deepStrictEqual(sounds(region), ["chest_smash:50:50"]);
  });

  it("ignores blows that miss", () => {
    const { region, pot } = placePot();
    // Its tile is 0.25 above its body, and the box spans 0.5 around that.
    for (const [x, y] of [
      [49.45, 50],
      [51.55, 50],
      [50, 48.2],
      [50, 50.3],
    ] as const) {
      strike(region, x, y);
    }
    assert.ok(region.has(pot.eid));
  });

  // As shops place them: a quarter below their tile, one above the other.
  function placeColumn() {
    const region = new FakeRegion();
    const pots = [50, 51, 52, 53].map((tile) =>
      region.place(new Pot(region, 0), 50, tile + 1.25),
    );
    const broken = () =>
      pots.flatMap((pot, i) => (region.has(pot.eid) ? [] : [i]));
    return { region, broken };
  }

  it("can be hit from the tiles around it", () => {
    for (const [side, x, y] of [
      ["left", 49, 51],
      ["right", 51, 51],
      ["above", 50, 50],
      ["below", 50, 52],
    ] as const) {
      const region = new FakeRegion();
      const pot = region.place(new Pot(region, 0), 50, 51.25);
      strikeFrom(region, x, y);
      assert.ok(!region.has(pot.eid), side);
    }
  });

  it("cannot be hit from a tile further away", () => {
    const { region, broken } = placeColumn();
    for (const [x, y] of [
      [48, 52],
      [52, 52],
      [50, 49],
      [50, 56],
    ] as const) {
      strikeFrom(region, x, y);
    }
    assert.deepStrictEqual(broken(), []);
  });

  it("breaks at most two of a column at a blow", () => {
    // Off the exact tile, where a blow is on the very edge of three.
    for (let offset = 0.05; offset < 1; offset += 0.1) {
      for (const x of [50, 51]) {
        const { region, broken } = placeColumn();
        strikeFrom(region, x, 52 + offset);
        assert.strictEqual(broken().length, 2, `from ${x}, ${52 + offset}`);
      }
    }
  });

  it("lets out an ambush that fights back at whoever broke it", () => {
    const { region, pot } = placePot();
    region.canSpawn(EntityType.soldier, () => new Guard(region));
    region.addDummy({ eid: "p1", type: "player", x: 50.5, y: 50 });
    pot.hide({ ambush: EntityType.soldier });

    strike(region, 50.5, 50, "wsw.sharp.12");
    const [guard] = region.spawned;
    assert.deepStrictEqual(
      [guard?.type, guard?.x, guard?.y],
      ["soldier", 50, 49.75],
    );
    assert.ok(!region.has(pot.eid));

    region.tick();
    const wounds = region
      .eventsOfType(EventType.PARTICLE_MACRO)
      .map((event) => event.origin?.eid);
    assert.deepStrictEqual(wounds, [guard?.eid], "the blow landed, once");
    const [reply] = region
      .eventsOfType(EventType.DIRECT_ATTACK)
      .filter((event) => event.origin?.eid === guard?.eid);
    assert.strictEqual(reply?.body, "51 49.5 null");
  });

  it("passes the blow on to an ambush from whichever side it came", () => {
    for (const [side, x, y] of [
      ["left", 49, 51],
      ["right", 51, 51],
      ["above", 50, 50],
      ["below", 50, 52],
    ] as const) {
      const region = new FakeRegion();
      region.canSpawn(EntityType.soldier, () => new Guard(region));
      const pot = region.place(new Pot(region, 0), 50, 51.25);
      pot.hide({ ambush: EntityType.soldier });

      strikeFrom(region, x, y, "wsw.sharp.12");
      region.tick();
      const wounds = region.eventsOfType(EventType.PARTICLE_MACRO);
      assert.strictEqual(wounds.length, 1, side);
    }
  });

  it("does not strike bystanders again when springing an ambush", () => {
    const region = new FakeRegion();
    region.canSpawn(EntityType.soldier, () => new Guard(region));
    // Placed first, so it has dealt with the blow before the pot breaks and a
    // second one would arrive as a second wound rather than in the same batch.
    const bystander = region.place(new Guard(region), 50, 50);
    const pot = region.place(new Pot(region, 0), 50, 50);
    pot.hide({ ambush: EntityType.soldier });

    strike(region, 50.5, 50);
    region.tick();

    const wounds = region
      .eventsOfType(EventType.PARTICLE_MACRO)
      .filter((event) => event.origin?.eid === bystander.eid);
    assert.strictEqual(wounds.length, 1);
  });

  it("forwards the blow as it was struck", () => {
    const { region, pot } = placePot();
    const delivered: Array<{ eid: string; wire: string }> = [];
    region.deliver = (eid, event) =>
      void delivered.push({ eid, wire: `${event}` });
    pot.hide({ ambush: EntityType.wolf });

    strike(region, 50.5, 49.75, "wsw.sharp.12");
    assert.deepStrictEqual(delivered, [
      {
        eid: region.spawned[0]!.eid,
        wire: "dakevt:p1\n50.5 49.75 wsw.sharp.12",
      },
    ]);
  });
});
