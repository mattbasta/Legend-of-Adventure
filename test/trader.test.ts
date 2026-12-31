import { describe, it } from "node:test";
import * as assert from "assert";

import { Trader } from "../src/entities/species/trader.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

const NAMES = ["Trader Tom", "Trader Bob", "Trader Alfred", "Trader Joe"];

const makeTrader = (region: FakeRegion): Trader =>
  region.place(new Trader(region), 50, 50);

const addAttacker = (region: FakeRegion) =>
  region.addDummy({ eid: "p1", type: EntityType.player, x: 51, y: 50 });

const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): number => Math.hypot(a.x - b.x, a.y - b.y);

describe("Trader", () => {
  it("describes itself for the client", () => {
    const { nametag, ...rest } = makeTrader(new FakeRegion()).describe();
    assert.deepStrictEqual(rest, {
      proto: "avatar",
      image: "trader",
      speed: 0.004,
    });
    assert.ok(NAMES.includes(nametag!), String(nametag));
  });

  it("goes by every name", () => {
    const names = Array.from(
      { length: 100 },
      (_, seed) => makeTrader(new FakeRegion({ seed })).nametag,
    );
    assert.deepStrictEqual([...new Set(names)].sort(), [...NAMES].sort());
  });

  it("keeps the same name for life", () => {
    for (let seed = 0; seed < 20; seed++) {
      const region = new FakeRegion({ seed });
      const trader = makeTrader(region);
      assert.strictEqual(trader.inspect(), trader.inspect());

      const atBirth = trader.describe();
      region.advance(10_000);
      assert.deepStrictEqual(trader.describe(), atBirth);
    }
  });

  it("wanders and chatters, without the blue particles", () => {
    const region = new FakeRegion();
    const trader = makeTrader(region);
    const attacker = addAttacker(region);

    region.advance(60_000);
    assert.ok(distance(trader, { x: 50, y: 50 }) > 0, "expected it to move");
    const [remark] = region.eventsOfType("chat");
    assert.ok(
      remark?.text.includes(`<span class="nametag">${trader.nametag}:</span> `),
      String(remark?.text),
    );

    // The original gave them off while running as well.
    region.strike(attacker.eid, trader);
    region.advance(2_000);
    assert.deepStrictEqual(
      region.eventsOfType("particles").map(({ macro }) => macro),
      ["bloodspatter"],
    );
  });

  it("bleeds and runs when hurt, and never hits back", () => {
    const region = new FakeRegion();
    const trader = makeTrader(region);
    const attacker = addAttacker(region);

    region.strike(attacker.eid, trader);
    region.advance(3_000);

    assert.deepStrictEqual(region.eventsOfType("particles"), [
      {
        type: "particles",
        origin: trader.eid,
        macro: "bloodspatter",
        count: 5,
        x: 0.5,
        y: 0,
        on: trader.eid,
      },
    ]);
    // Twelve tiles is as far as it could possibly get in the time.
    assert.ok(
      distance(trader, attacker) > 6,
      `only got ${distance(trader, attacker)} away`,
    );
    assert.strictEqual(
      region.eventsOfType("attack").length,
      1,
      "expected no blow but the first",
    );
  });

  it("takes twenty blows to kill, and leaves nothing behind", () => {
    const region = new FakeRegion();
    const trader = makeTrader(region);
    for (let blow = 1; blow <= 20; blow++) {
      assert.ok(region.has(trader.eid), `dead before blow ${blow}`);
      region.strike("p1", trader);
      region.tick();
    }
    assert.ok(!region.has(trader.eid));
    assert.deepStrictEqual(region.items, []);
  });
});
