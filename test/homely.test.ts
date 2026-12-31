import { describe, it } from "node:test";
import * as assert from "assert";

import { Homely } from "../src/entities/species/homely.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

const SPRITES = ["homely1", "homely2", "homely3", "old_woman1", "old_woman2"];
const NAMES = [
  "Carl",
  "Bob",
  "Jordan",
  "Little Timmy",
  "Little Tammy",
  "Sips",
  "Bilbo",
  "Kip",
  "Tina",
  "Grandma",
];

const makeHomely = (region: FakeRegion): Homely =>
  region.place(new Homely(region), 50, 50);

const addAttacker = (region: FakeRegion) =>
  region.addDummy({ eid: "p1", type: EntityType.player, x: 51, y: 50 });

const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): number => Math.hypot(a.x - b.x, a.y - b.y);

describe("Homely", () => {
  it("describes itself for the client", () => {
    const homely = makeHomely(new FakeRegion());
    const { image, nametag, ...rest } = homely.describe();
    assert.deepStrictEqual(rest, { proto: "avatar", speed: 0.00075 });
    assert.ok(SPRITES.includes(image!), String(image));
    assert.ok(NAMES.includes(nametag!), String(nametag));
  });

  it("comes in every sprite and goes by every name", () => {
    const people = Array.from({ length: 200 }, (_, seed) =>
      makeHomely(new FakeRegion({ seed })).describe(),
    );
    const seen = (key: "image" | "nametag") =>
      [...new Set(people.map((person) => person[key]))].sort();

    assert.deepStrictEqual(seen("image"), [...SPRITES].sort());
    assert.deepStrictEqual(seen("nametag"), [...NAMES].sort());
  });

  it("keeps the same face and name for life", () => {
    for (let seed = 0; seed < 20; seed++) {
      const region = new FakeRegion({ seed });
      const homely = makeHomely(region);
      assert.strictEqual(homely.inspect(), homely.inspect());

      const atBirth = homely.describe();
      region.advance(10_000);
      assert.deepStrictEqual(homely.describe(), atBirth);
    }
  });

  it("potters about and talks to itself", () => {
    const region = new FakeRegion();
    const homely = makeHomely(region);

    region.advance(60_000);

    assert.ok(distance(homely, { x: 50, y: 50 }) > 0, "expected it to move");
    const [remark] = region.eventsOfType("chat");
    assert.ok(
      remark?.text.includes(`<span class="nametag">${homely.nametag}:</span> `),
      String(remark?.text),
    );
  });

  it("bleeds and runs when hurt, and never hits back", () => {
    const region = new FakeRegion();
    const homely = makeHomely(region);
    const attacker = addAttacker(region);

    region.strike(attacker.eid, homely);
    region.advance(8_000);

    assert.deepStrictEqual(region.eventsOfType("particles"), [
      {
        type: "particles",
        origin: homely.eid,
        macro: "bloodspatter",
        count: 5,
        x: 0.5,
        y: 0,
        on: homely.eid,
      },
    ]);
    // Six tiles is as far as it could possibly get in the time.
    assert.ok(
      distance(homely, attacker) > 4,
      `only got ${distance(homely, attacker)} away`,
    );
    assert.strictEqual(
      region.eventsOfType("attack").length,
      1,
      "expected no blow but the first",
    );
  });

  it("takes eight blows to kill, and leaves nothing behind", () => {
    const region = new FakeRegion();
    const homely = makeHomely(region);
    for (let blow = 1; blow <= 8; blow++) {
      assert.ok(region.has(homely.eid), `dead before blow ${blow}`);
      region.strike("p1", homely);
      region.tick();
    }
    assert.ok(!region.has(homely.eid));
    assert.deepStrictEqual(region.items, []);
  });
});
