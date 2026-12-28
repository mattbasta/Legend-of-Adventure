import { describe, it } from "node:test";
import * as assert from "assert";

import { Sheep } from "../src/entities/species/sheep.ts";
import { Zombie } from "../src/entities/species/zombie.ts";
import { Faction } from "../src/entities/types.ts";
import { EventType } from "../src/events.ts";
import { EntityType, INANIMATE_TYPES } from "../src/types.ts";
import { FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const GROANS = [
  "UURrrrrGGHHHH",
  "auughghhhHHHHH",
  "MMMUuuuhhhhhh",
  "BLLuuuhhrrrrrrr",
];

const UNDEAD: readonly EntityType[] = [
  EntityType.zombie,
  EntityType.deathWaker,
];

const makeZombie = (region: FakeRegion, x = 50, y = 50): Zombie =>
  region.place(new Zombie(region), x, y);

const strikes = (region: FakeRegion) =>
  region.eventsOfType(EventType.DIRECT_ATTACK);

/** How many times something bled, or whatever it is that zombies do. */
const wounds = (region: FakeRegion, { eid }: Zombie): number =>
  region
    .eventsOfType(EventType.PARTICLE_MACRO)
    .filter((event) => event.body === `0.5 0 zombiesquish 5 ${eid}`).length;

describe("Zombie", () => {
  it("describes itself for the client", () => {
    assert.deepStrictEqual(makeZombie(new FakeRegion()).describe(), {
      proto: "avatar",
      image: "zombie",
      speed: 0.005,
    });
  });

  it("groans in text and sound every 5 to 8 seconds", () => {
    const region = new FakeRegion();
    const zombie = makeZombie(region);
    const said = new Set<string>();
    let last = 0;

    while (region.now < 180_000) {
      const from = region.broadcasts.length;
      region.tick();
      const news = region.broadcasts.slice(from);
      const chat = news.find(({ type }) => type === EventType.CHAT);
      const sound = news.find(({ type }) => type === EventType.SOUND);
      if (!chat && !sound) {
        continue;
      }

      const gap = region.now - last;
      assert.ok(gap >= 5_000 && gap <= 8_000 + TICK_MS, `gap of ${gap}ms`);
      last = region.now;

      assert.ok(chat && sound, "expected to both see and hear it");
      assert.strictEqual(chat.origin?.eid, zombie.eid);
      assert.match(sound.body, /^zombie_groan:/);
      // No nametag: just the groan, after where it came from.
      said.add(chat.body.split("\n")[1]!);
    }

    assert.deepStrictEqual([...said].sort(), [...GROANS].sort());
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
    assert.strictEqual(region.eventsOfType(EventType.DEATH).length, 1);
    assert.deepStrictEqual(region.items, [], "zombies carry nothing");
  });

  for (const type of Object.values(EntityType)) {
    const spared = UNDEAD.includes(type) || INANIMATE_TYPES.has(type);
    it(`${spared ? "leaves alone" : "hunts"}: ${type}`, () => {
      const region = new FakeRegion();
      const zombie = makeZombie(region);
      region.addDummy({
        eid: "seen",
        type,
        x: 60,
        y: 50,
        faction: UNDEAD.includes(type) ? Faction.undead : null,
      });

      region.advance(10_000);

      if (spared) {
        assert.strictEqual(strikes(region).length, 0);
      } else {
        assert.strictEqual(strikes(region)[0]?.body, "60 50 null");
        assert.strictEqual(strikes(region)[0]?.origin?.eid, zombie.eid);
      }
    });
  }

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

    assert.strictEqual(strikes(region)[1]?.origin?.eid, victim.eid);
    assert.ok(wounds(region, clumsy) >= 1);
  });

  it("comes to blows with another over the same prey", () => {
    const region = new FakeRegion();
    const zombies = [44, 56].map((x) => makeZombie(region, x));
    // Too weak to outlast them, so any fighting after that is their own.
    const sheep = region.place(new Sheep(region), 50, 50);

    region.advance(20_000);

    assert.ok(!region.has(sheep.eid), "expected the sheep to be caught");
    assert.ok(
      zombies.some((zombie) => wounds(region, zombie) > 0),
      "expected one to be caught by the other's swing",
    );
    assert.strictEqual(
      zombies.filter(({ eid }) => region.has(eid)).length,
      1,
      "expected it to end in a fight to the death",
    );
  });
});
