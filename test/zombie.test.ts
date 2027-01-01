import { describe, it } from "node:test";
import * as assert from "assert";

import { CLAWS } from "../src/entities/constants.ts";
import { Zombie } from "../src/entities/species/zombie.ts";
import { EntityType, INANIMATE_TYPES, UNDEAD_TYPES } from "../src/types.ts";
import { FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const LINES = [
  "Braainsss...",
  "Come closer...",
  "Sooo hungryyy...",
  "Join usss...",
  "Just one biiite...",
  "Nooo, don't ruuun...",
];

const makeZombie = (region: FakeRegion, x = 50, y = 50): Zombie =>
  region.place(new Zombie(region), x, y);

const strikes = (region: FakeRegion) => region.eventsOfType("attack");

/** How many times something bled, or whatever it is that zombies do. */
const wounds = (region: FakeRegion, { eid }: Zombie): number =>
  region
    .eventsOfType("particles")
    .filter(({ macro, on }) => macro === "zombiesquish" && on === eid).length;

describe("Zombie", () => {
  it("describes itself for the client", () => {
    assert.deepStrictEqual(makeZombie(new FakeRegion()).describe(), {
      proto: "avatar",
      image: "zombie",
      speed: 0.005,
    });
  });

  it("says something every 5 to 8 seconds", () => {
    const region = new FakeRegion();
    const zombie = makeZombie(region);
    const said = new Set<string>();
    let last = 0;

    while (region.now < 180_000) {
      const from = region.broadcasts.length;
      region.tick();
      const news = region.broadcasts.slice(from);
      const chat = news.find((event) => event.type === "chat");
      const sound = news.find((event) => event.type === "sound");
      if (!chat && !sound) {
        continue;
      }

      const gap = region.now - last;
      assert.ok(gap >= 5_000 && gap <= 8_000 + TICK_MS, `gap of ${gap}ms`);
      last = region.now;

      // Clients say it out loud, so there is no sound to go with it.
      assert.ok(chat && !sound);
      assert.strictEqual(chat.origin, zombie.eid);
      // No nametag: just the line.
      said.add(chat.text);
    }

    assert.deepStrictEqual([...said].sort(), [...LINES].sort());
  });

  it("squishes when hurt, and takes eight blows to put down", () => {
    const region = new FakeRegion();
    const zombie = makeZombie(region);

    for (let blow = 1; blow <= 8; blow++) {
      assert.ok(region.has(zombie.eid), `dead before blow ${blow}`);
      region.strike("p1", zombie);
      region.tick();
      assert.strictEqual(wounds(region, zombie), blow);
    }

    assert.ok(!region.has(zombie.eid));
    assert.strictEqual(region.eventsOfType("entityDied").length, 1);
    assert.deepStrictEqual(region.items, [], "zombies carry nothing");
  });

  for (const type of Object.values(EntityType)) {
    const spared = UNDEAD_TYPES.has(type) || INANIMATE_TYPES.has(type);
    it(`${spared ? "leaves alone" : "hunts"}: ${type}`, () => {
      const region = new FakeRegion();
      const zombie = makeZombie(region);
      region.addDummy({ eid: "seen", type, x: 60, y: 50 });

      region.advance(10_000);

      if (spared) {
        assert.strictEqual(strikes(region).length, 0);
      } else {
        assert.deepStrictEqual(strikes(region)[0], {
          type: "attack",
          origin: zombie.eid,
          x: 60.5,
          y: 49.5,
          weapon: CLAWS,
        });
      }
    });
  }

  it("can be heard with each blow it strikes", () => {
    const region = new FakeRegion();
    makeZombie(region);
    region.addDummy({ eid: "p1", type: EntityType.player, x: 52, y: 50 });
    region.advance(10_000);
    const blows = region
      .eventsOfType("sound")
      .filter(({ sound }) => sound === "zombie_attack");
    assert.ok(blows.length > 3);
    assert.strictEqual(blows.length, strikes(region).length);
  });

  it("never picks a fight with another zombie", () => {
    const region = new FakeRegion();
    const zombies = [49, 50, 51].map((x) => makeZombie(region, x));

    region.advance(120_000);

    assert.strictEqual(strikes(region).length, 0);
    assert.ok(zombies.every(({ eid }) => region.has(eid)));
  });

  it("hits back at a zombie that hits it", () => {
    const region = new FakeRegion();
    const victim = makeZombie(region, 50);
    const clumsy = makeZombie(region, 53);
    region.strike(clumsy.eid, victim);

    region.tick();
    assert.strictEqual(wounds(region, victim), 1);
    region.advance(2_000);

    assert.strictEqual(strikes(region)[1]?.origin, victim.eid);
    assert.ok(wounds(region, clumsy) >= 1);
  });

  it("lets go of another zombie after two and a half seconds", () => {
    const region = new FakeRegion();
    const victim = makeZombie(region, 50);
    // Always out of reach, or they would be at each other for longer.
    const other = region.addDummy({
      eid: "z",
      type: EntityType.zombie,
      x: 55,
      y: 50,
    });
    region.strike(other.eid, victim);
    region.tick();
    const from = region.now;
    while (victim.behavior.current.kind === "chasing") {
      other.x = victim.x + 5;
      region.tick();
      assert.ok(region.now <= from + 2_500, "expected it to let go by now");
    }
    assert.strictEqual(region.now, from + 2_500);
  });

  it("never lets go of somebody it would hunt anyway", () => {
    const region = new FakeRegion();
    const zombie = makeZombie(region);
    const player = region.addDummy({
      eid: "p1",
      type: EntityType.player,
      x: 55,
      y: 50,
    });
    region.strike(player.eid, zombie);
    region.tick();
    while (region.now < 30_000) {
      player.x = zombie.x + (region.now % 20_000 < 10_000 ? 5 : -5);
      region.tick();
      assert.strictEqual(zombie.behavior.current.kind, "chasing");
    }
  });

  it("gets over being hit by another", () => {
    const region = new FakeRegion();
    const zombies = [50, 51].map((x) => makeZombie(region, x));
    region.strike(zombies[1]!.eid, zombies[0]!, CLAWS);

    region.advance(10_000);
    const blows = strikes(region).length;
    assert.ok(blows > 1, "expected it to hit back first");
    region.advance(60_000);
    assert.strictEqual(strikes(region).length, blows);
    assert.ok(zombies.every(({ eid }) => region.has(eid)));
  });
});
