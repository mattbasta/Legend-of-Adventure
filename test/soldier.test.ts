import { describe, it } from "node:test";
import * as assert from "assert";

import {
  HURT_DISTANCE,
  SOLDIER_WEAPON,
  TICKLING_FINGERS,
} from "../src/entities/constants.ts";
import { Bully } from "../src/entities/species/bully.ts";
import { Child } from "../src/entities/species/child.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { Soldier } from "../src/entities/species/soldier.ts";
import type { Point } from "../src/entities/types.ts";
import { EventType } from "../src/events.ts";
import { EntityType, UNDEAD_TYPES } from "../src/types.ts";
import { type Dummy, FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const THREATS = [
  "Get back here, criminal!",
  "We don't take kindly to your type around here!",
  "Get out of our town!",
];

const makeSoldier = (region: FakeRegion, x = 50, y = 50): Soldier =>
  region.place(new Soldier(region), x, y);

const addPlayer = (
  region: FakeRegion,
  x: number,
  y: number,
  eid = "p1",
): Dummy => region.addDummy({ eid, type: EntityType.player, x, y });

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

const mood = (soldier: Soldier) => soldier.behavior.current.kind;

const strikesBy = (region: FakeRegion, { eid }: Soldier) =>
  region
    .eventsOfType(EventType.DIRECT_ATTACK)
    .filter(({ origin }) => origin?.eid === eid);

const chat = (region: FakeRegion) =>
  region.eventsOfType(EventType.CHAT).map(({ body }) => body.split("\n")[1]!);

/** Asserts that a soldier has not so much as moved. */
function assertUnmoved(
  region: FakeRegion,
  soldier: Soldier,
  why: string = "undefined reason",
) {
  assert.deepStrictEqual(region.locationUpdates(soldier.eid), [], why);
  assert.deepStrictEqual(strikesBy(region, soldier), [], why);
}

/** Asserts that a soldier runs `culprit` down and strikes back. */
function assertBroughtDownOn(
  region: FakeRegion,
  soldier: Soldier,
  culprit: Dummy,
  withinMs = 5_000,
) {
  region.advance(withinMs);
  assert.ok(
    distance(soldier, culprit) <= HURT_DISTANCE,
    `still ${distance(soldier, culprit)} tiles off`,
  );
  assert.strictEqual(
    strikesBy(region, soldier)[0]?.body,
    `${culprit.x + 0.5} ${culprit.y - 0.5} ${SOLDIER_WEAPON}`,
  );
}

describe("Soldier", () => {
  it("wears one of three uniforms", () => {
    const sprites = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const { image, ...rest } = makeSoldier(
        new FakeRegion({ seed }),
      ).describe();
      sprites.add(image!);
      assert.deepStrictEqual(rest, {
        proto: "avatar",
        speed: 0.0075,
        nametag: "Soldier",
      });
    }
    assert.deepStrictEqual([...sprites].sort(), [
      "soldier1",
      "soldier2",
      "soldier3",
    ]);
  });

  it("keeps the same uniform, and never mentions its weapon", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const { image } = soldier;
    region.strike(addPlayer(region, 60, 50).eid, { x: 60, y: 50 });
    region.advance(3000);

    const frames = region
      .eventsOfType(EventType.ENTITY_UPDATE)
      .map(({ body }) => body);
    assert.ok(frames.length > 0);
    for (const frame of [...frames, soldier.toString()]) {
      assert.strictEqual(JSON.parse(frame.split("\n")[0]!).image, image);
      assert.doesNotMatch(frame, /wsp/);
    }
  });

  it("stands its ground, saying nothing, while all is well", () => {
    for (let seed = 0; seed < 10; seed++) {
      const region = new FakeRegion({ seed });
      const soldier = makeSoldier(region);
      addPlayer(region, 51, 50);
      region.advance(60_000);
      assertUnmoved(region, soldier);
      assert.deepStrictEqual(chat(region), []);
    }
  });

  it("survives twelve blows and not the thirteenth", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    for (let blow = 1; blow <= 13; blow++) {
      assert.ok(region.has(soldier.eid), `dead before blow ${blow}`);
      region.strike("p1", soldier);
      region.tick();
    }
    assert.ok(!region.has(soldier.eid));
  });

  it("drops one sword, and the better ones much less often", () => {
    const counts = new Map<string, number>();
    const levels = new Set<string>();
    const RUNS = 2000;
    for (let seed = 0; seed < RUNS; seed++) {
      const region = new FakeRegion({ seed });
      makeSoldier(region).die();
      assert.strictEqual(region.items.length, 1);
      const [kind, prefix, level] = region.items[0]!.code.split(".");
      assert.strictEqual(kind, "wsw");
      counts.set(prefix!, (counts.get(prefix!) ?? 0) + 1);
      levels.add(level!);
    }
    assert.deepStrictEqual([...levels].sort(), ["2", "3", "4", "5", "6"]);

    // Each is a quarter of the range of a cubed roll, hence the cube roots.
    let below = 0;
    for (const [i, prefix] of ["old", "plain", "sharp", "forged"].entries()) {
      const upTo = Math.cbrt((i + 1) / 4);
      const share = (counts.get(prefix) ?? 0) / RUNS;
      assert.ok(
        Math.abs(share - (upTo - below)) < 0.04,
        `${prefix}: ${share}, expected about ${upTo - below}`,
      );
      below = upTo;
    }
    assert.strictEqual(counts.size, 4);
  });
});

describe("a soldier who sees an attack", () => {
  it("comes down on whoever attacks a child", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region, 30, 50);
    const child = region.place(new Child(region), 50, 50);
    const player = addPlayer(region, 49, 50);

    region.strike(player.eid, child);
    region.tick();
    assert.strictEqual(child.vitals.health, 90);
    assertBroughtDownOn(region, soldier, player);
  });

  it("does the same however the blow turned out", () => {
    const region = new FakeRegion();
    const sheep = region.place(new Sheep(region), 60, 50);
    // Nothing left to lose, and still on its feet.
    sheep.vitals.immortal = true;
    sheep.vitals.set(0);
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 61, 50);
    region.strike(player.eid, sheep);
    region.tick();
    assert.ok(!sheep.gone);
    assertBroughtDownOn(region, soldier, player);

    // Nor does it have to land on anyone at all.
    const empty = new FakeRegion();
    const guard = makeSoldier(empty);
    const flailing = addPlayer(empty, 60, 50);
    empty.strike(flailing.eid, flailing);
    assertBroughtDownOn(empty, guard, flailing);
  });

  it("notices from up to 50 tiles away, and goes all the way there", () => {
    const attackFrom = (x: number) => {
      const region = new FakeRegion({ width: 120 });
      const soldier = makeSoldier(region, 10, 50);
      const player = addPlayer(region, x, 50);
      region.strike(player.eid, player);
      return { region, soldier, player };
    };

    const near = attackFrom(60);
    assertBroughtDownOn(near.region, near.soldier, near.player, 10_000);

    const far = attackFrom(60.5);
    far.region.advance(10_000);
    assertUnmoved(far.region, far.soldier);
  });

  it("walks around a wall to get there", () => {
    const region = new FakeRegion();
    region.hitmap.fillArea(55, 40, 1, 20);
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 60, 50);
    region.strike(player.eid, player);
    assertBroughtDownOn(region, soldier, player);
  });

  it("pays no attention to a blow from a soldier's weapon", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 55, 50);
    region.strike(player.eid, player, SOLDIER_WEAPON);
    region.advance(5000);
    assertUnmoved(region, soldier);
  });

  it("lets a bully tickle a child right in front of it", () => {
    const region = new FakeRegion({ width: 12, height: 12 });
    const child = region.place(new Child(region), 9, 6);
    const bully = region.place(new Bully(region), 3, 6);
    const soldier = makeSoldier(region, 6, 6);
    region.advance(60_000);

    const tickles = region.eventsOfType(EventType.DIRECT_ATTACK);
    assert.ok(tickles.length > 20, `only ${tickles.length} tickles`);
    assert.ok(
      tickles.some((event) => {
        const [x, y] = event.body.split(" ").map(Number);
        return soldier.hitsMe({
          source: bully.eid,
          x: x!,
          y: y!,
          blow: { damage: 0, weapon: TICKLING_FINGERS },
        });
      }),
      "expected some of it to have landed on the soldier",
    );
    assertUnmoved(region, soldier);
    assert.strictEqual(soldier.vitals.health, 125);
    assert.strictEqual(child.vitals.health, 100);
  });

  it("sees one attacker through before turning to another", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const west = addPlayer(region, 40, 50, "west");
    const east = addPlayer(region, 61, 50, "east");
    region.strike(west.eid, west);
    region.tick();
    // One blow a tick from the other side does not call it off...
    for (let i = 0; i < 20; i++) {
      region.strike(east.eid, east);
      region.tick();
    }
    assert.ok(distance(soldier, west) <= HURT_DISTANCE, `at ${soldier.x}`);

    // ...unless the soldier is the one being hit.
    region.strike(east.eid, soldier);
    region.advance(5000);
    assert.ok(distance(soldier, east) <= HURT_DISTANCE, `at ${soldier.x}`);
  });

  it("stands where it ended up once the attacker is gone", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 60, 50);
    region.strike(player.eid, player);
    region.advance(1000);
    region.removeDummy(player.eid);
    region.tick();

    const { x, y } = soldier;
    assert.ok(x > 55, "expected it to have been on its way");
    region.advance(30_000);
    assert.deepStrictEqual([soldier.x, soldier.y], [x, y]);
    assert.strictEqual(
      region.locationUpdates(soldier.eid).at(-1)?.velocity.join(),
      "0,0",
    );
  });
});

describe("a soldier on the lookout", () => {
  for (const type of Object.values(EntityType)) {
    const enemy = type === EntityType.wolf || UNDEAD_TYPES.has(type);
    it(`${enemy ? "attacks on sight" : "leaves alone"}: ${type}`, () => {
      const region = new FakeRegion();
      const soldier = makeSoldier(region);
      const seen = region.addDummy({ eid: "seen", type, x: 60, y: 50 });
      if (enemy) {
        assertBroughtDownOn(region, soldier, seen);
      } else {
        region.advance(5_000);
        assertUnmoved(region, soldier);
      }
    });
  }

  it("cannot be drawn from its post by what is too far off", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    region.addDummy({ eid: "w", type: EntityType.wolf, x: 65.5, y: 50 });
    region.advance(5_000);
    assertUnmoved(region, soldier);
  });
});

describe("a soldier who is hit", () => {
  it("runs once it is down to a quarter, whoever else is making trouble", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 49, 50);
    for (let blow = 1; blow <= 9; blow++) {
      region.strike(player.eid, soldier);
      region.tick();
    }
    assert.strictEqual(soldier.vitals.health, 35);
    assert.strictEqual(mood(soldier), "chasing");

    region.strike(player.eid, soldier);
    region.tick();
    assert.strictEqual(mood(soldier), "fleeing");
    // A crime in plain view does not turn it back.
    region.strike(player.eid, player);
    region.tick();
    assert.strictEqual(mood(soldier), "fleeing");
    region.advance(4_000);
    assert.ok(distance(soldier, player) >= 15);
  });

  it("hits back", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 45, 45);
    region.strike(player.eid, soldier);
    region.tick();
    assert.strictEqual(soldier.vitals.health, 115);
    assertBroughtDownOn(region, soldier, player);
  });

  it("takes the damage of a soldier's weapon, but lets it go", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 49, 50);
    region.strike(player.eid, soldier, SOLDIER_WEAPON);
    region.advance(5000);
    assert.strictEqual(soldier.vitals.health, 115);
    assertUnmoved(region, soldier);
  });

  it("thinks nothing of being tickled", () => {
    const region = new FakeRegion();
    const soldier = makeSoldier(region);
    const player = addPlayer(region, 49, 50);
    region.strike(player.eid, soldier, TICKLING_FINGERS);
    region.advance(5000);
    assertUnmoved(region, soldier);
  });

  it("never turns on the soldier beside it", () => {
    const region = new FakeRegion();
    const soldiers = [45, 55].map((x) => makeSoldier(region, x, 50));
    const player = addPlayer(region, 50, 50);
    region.strike(player.eid, player);
    // Shoulder to shoulder with the culprit, they clip each other.
    region.advance(1500);
    assert.ok(
      soldiers.some(({ vitals }) => vitals.health < 125),
      "expected a stray blow or two",
    );

    region.removeDummy(player.eid);
    region.tick();
    const strikes = region.eventsOfType(EventType.DIRECT_ATTACK).length;
    region.advance(10_000);
    assert.strictEqual(
      region.eventsOfType(EventType.DIRECT_ATTACK).length,
      strikes,
    );
    assert.ok(soldiers.every(({ eid }) => region.has(eid)));
  });
});

describe("a soldier's threats", () => {
  it("come every 3 to 8 seconds for as long as it is attacking", () => {
    const region = new FakeRegion();
    makeSoldier(region);
    const player = addPlayer(region, 60, 50);
    region.strike(player.eid, player);

    const said = new Set<string>();
    let heard = 0;
    let last = 0;
    while (region.now < 180_000) {
      region.tick();
      const lines = chat(region);
      if (lines.length === heard) {
        continue;
      }
      assert.strictEqual(lines.length, heard + 1);
      const gap = region.now - last;
      const [min, max] = heard === 0 ? [4_000, 14_000] : [3_000, 8_000];
      assert.ok(gap >= min && gap <= max + TICK_MS, `gap of ${gap}ms`);
      heard = lines.length;
      last = region.now;
      said.add(lines.at(-1)!);
    }
    assert.deepStrictEqual(
      [...said].sort(),
      THREATS.map(
        (line) => `<span class="nametag">Soldier:</span> ${line}`,
      ).sort(),
    );

    // Nobody left to threaten.
    region.removeDummy(player.eid);
    region.advance(60_000);
    assert.strictEqual(chat(region).length, heard);
  });
});
