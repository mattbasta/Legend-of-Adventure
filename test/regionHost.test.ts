import { after, afterEach, beforeEach, describe, it, mock } from "node:test";
import * as assert from "assert";

import {
  PLAYER_ATTACK_COOLDOWN_MS,
  SOLDIER_WEAPON,
  TICKLING_FINGERS,
} from "../src/entities/constants.ts";
import { Entity } from "../src/entities/entity.ts";
import { Item } from "../src/entities/item.ts";
import { MAX_HEALTH, Player } from "../src/entities/player.ts";
import { Chest } from "../src/entities/props/chest.ts";
import { Pot } from "../src/entities/props/pot.ts";
import { Bully } from "../src/entities/species/bully.ts";
import { Child } from "../src/entities/species/child.ts";
import { DeathWaker } from "../src/entities/species/deathWaker.ts";
import { Homely } from "../src/entities/species/homely.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { Soldier } from "../src/entities/species/soldier.ts";
import { Trader } from "../src/entities/species/trader.ts";
import { Wolf } from "../src/entities/species/wolf.ts";
import { Zombie } from "../src/entities/species/zombie.ts";
import type { RegionView } from "../src/entities/types.ts";
import type { RegionEvent } from "../src/events.ts";
import { middleOf } from "../src/geometry.ts";
import { logger } from "../src/logger.ts";
import { disposeAllRegions, getRegion, Region } from "../src/regions.ts";
import type { OfType, ServerMessage } from "../src/shared/messages.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import { EntityType } from "../src/types.ts";
import { FakeClient } from "./support/fakeClient.ts";

const TICK_MS = 100;
/** How long a player who has swung waits before the next one counts. */
const SWING_TICKS = Math.ceil(PLAYER_ATTACK_COOLDOWN_MS / TICK_MS);

/**
 * The spawn region for real, with its own timer stopped, its residents sent
 * away, and a clock that moves only when a test ticks it.
 */
function emptySpawnRegion() {
  const region = getRegion(WorldType.Overworld, RegionType.Field, 0, 0)!;
  clearInterval(region.ticker);
  for (const entity of region.entities) {
    region.remove(entity);
  }
  let now = 0;
  region.clock = () => now;
  const tick = (times = 1) => {
    for (let i = 0; i < times; i++) {
      now += TICK_MS;
      region.tick();
    }
  };
  const place = <E extends Entity>(entity: E, x: number, y: number): E => {
    entity.x = x;
    entity.y = y;
    region.add(entity);
    return entity;
  };
  return { region, tick, place, now: () => now };
}

/** The real player, and the client it belongs to, which has settled in. */
function join() {
  const client = new FakeClient();
  const player = new Player(client);
  client.forget();
  return Object.assign(client, { player });
}

const carried = ({ inventory: { slots, counts } }: Player, code: string) =>
  slots.reduce((sum, slot, i) => sum + (slot === code ? counts[i]! : 0), 0);

let world: ReturnType<typeof emptySpawnRegion>;
beforeEach(() => {
  world = emptySpawnRegion();
});
afterEach(() => {
  mock.restoreAll();
  disposeAllRegions();
});
after(disposeAllRegions);

describe("Region as an EntityHost", () => {
  it("answers for its terrain, and tells everyone the same time", () => {
    const { region, tick, place, now } = world;
    assert.strictEqual(region.width, region.terrain.width);
    assert.strictEqual(region.height, region.terrain.height);
    assert.strictEqual(region.hitmap, region.terrain.hitmap);

    const sheep = place(new Sheep(region), 50, 50);
    const turn = mock.method(sheep, "tick");
    tick(3);
    assert.strictEqual(turn.mock.calls[2]!.arguments[0], now());
    assert.strictEqual(sheep.clock(), now());
  });

  it("seeds an entity's randomness from where and who it is", () => {
    const { region } = world;
    const roll = (eid: string) => region.rngFor(eid).uniform();
    assert.strictEqual(roll("e1"), roll("e1"));
    assert.notStrictEqual(roll("e1"), roll("e2"));
  });

  describe("tick", () => {
    it("hands every new entity the same view", () => {
      const { region, tick, place } = world;
      const views: RegionView[] = [];
      for (const x of [40, 60]) {
        const sheep = place(new Sheep(region), x, 50);
        mock.method(sheep, "tick", (_now: number, view: RegionView) => {
          views.push(view);
        });
      }
      tick();
      assert.strictEqual(views.length, 2);
      assert.strictEqual(views[0], views[1]);
      assert.strictEqual(views[0], region.view());
    });

    it("makes arrivals wait a tick, and skips whoever has left", () => {
      const { region, tick, place } = world;
      const newcomer = new Sheep(region);
      const first = place(new Sheep(region), 40, 50);
      const second = place(new Sheep(region), 60, 50);
      const newcomerTurn = mock.method(newcomer, "tick", () => {});
      const secondTurn = mock.method(second, "tick", () => {});
      mock.method(
        first,
        "tick",
        () => {
          region.add(newcomer);
          second.remove();
        },
        { times: 1 },
      );

      tick();
      assert.strictEqual(newcomerTurn.mock.callCount(), 0);
      assert.strictEqual(secondTurn.mock.callCount(), 0);
      tick();
      assert.strictEqual(newcomerTurn.mock.callCount(), 1);
    });

    it("survives an entity whose turn throws", () => {
      const { region, tick, place } = world;
      const broken = place(new Sheep(region), 40, 50);
      const healthy = place(new Sheep(region), 60, 50);
      mock.method(broken, "tick", () => {
        throw new Error("broken on purpose");
      });
      const turn = mock.method(healthy, "tick");
      tick();
      assert.strictEqual(turn.mock.callCount(), 1);
    });
  });

  describe("broadcast", () => {
    it("reaches everyone but whoever said it", () => {
      const { region, place } = world;
      const { player } = join();
      const speaker = place(new Sheep(region), 40, 50);
      const listener = place(new Sheep(region), 60, 50);
      const received = [speaker, listener].map((e) =>
        mock.method(e, "receive"),
      );
      const toPlayer = mock.method(player, "receive");

      speaker.sound("bleat");
      assert.deepStrictEqual(
        received.map(({ mock }) => mock.callCount()),
        [0, 1],
      );
      assert.strictEqual(toPlayer.mock.callCount(), 1);
    });

    it("sends position updates to players and nobody else", () => {
      const { region, place } = world;
      const walker = join();
      const watcher = join();
      const sheep = place(new Sheep(region), 40, 50);
      const chest = place(new Chest(region), 60, 50);
      const ignored = [sheep, chest].map((e) => mock.method(e, "receive"));

      walker.goTo(51, 52);
      sheep.broadcastLocation();
      assert.deepStrictEqual(
        ignored.map(({ mock }) => mock.callCount()),
        [0, 0],
      );
      assert.deepStrictEqual(
        watcher.ofType("entityUpdated").map(({ origin }) => origin),
        [walker.player.eid, sheep.eid],
      );
    });
  });

  it("delivers to one entity, and shrugs at strangers", () => {
    const { region, place } = world;
    const { player } = join();
    const sheep = place(new Sheep(region), 40, 50);
    const bystander = place(new Sheep(region), 60, 50);
    const toPlayer = mock.method(player, "receive");
    const toSheep = mock.method(sheep, "receive");
    const toBystander = mock.method(bystander, "receive");

    const event: RegionEvent = {
      type: "sound",
      origin: null,
      sound: "bleat",
      x: 1,
      y: 1,
    };
    region.deliver(player.eid, event);
    region.deliver(sheep.eid, event);
    region.deliver("nobody", event);
    assert.deepStrictEqual(
      [toPlayer, toSheep, toBystander].map(({ mock }) => mock.callCount()),
      [1, 1, 0],
    );
  });

  it("offers items to players only, and only while they fit", () => {
    const { region, place } = world;
    const { player } = join();
    assert.strictEqual(region.offerItem(player.eid, "p1"), true);
    assert.strictEqual(carried(player, "p1"), 1);

    for (const code of ["f0", "f1"]) {
      region.offerItem(player.eid, code);
    }
    assert.strictEqual(region.offerItem(player.eid, "f2"), false);

    const chest = place(new Chest(region), 50, 50);
    const sheep = place(new Sheep(region), 50, 50);
    for (const eid of [chest.eid, sheep.eid, "nobody"]) {
      assert.strictEqual(region.offerItem(eid, "f5"), false, eid);
    }
  });

  it("spawns every type but the player", () => {
    const { region } = world;
    const spawned = (type: EntityType) =>
      region.getEntity(region.spawn(type, 30, 40)!)!;
    for (const [type, Class] of [
      [EntityType.sheep, Sheep],
      [EntityType.item, Item],
      [EntityType.chest, Chest],
      [EntityType.pot, Pot],
      [EntityType.wolf, Wolf],
      [EntityType.zombie, Zombie],
      [EntityType.deathWaker, DeathWaker],
      [EntityType.homely, Homely],
      [EntityType.trader, Trader],
      [EntityType.child, Child],
      [EntityType.bully, Bully],
      [EntityType.soldier, Soldier],
    ] as const) {
      const entity = spawned(type);
      assert.ok(entity instanceof Class, type);
      assert.deepStrictEqual([entity.x, entity.y], [30, 40]);
    }
  });

  it("logs and refuses a type it cannot spawn", () => {
    const { region } = world;
    const logged = mock.method(logger, "error", () => {});
    for (const type of [EntityType.player, "dragon" as EntityType]) {
      assert.strictEqual(region.spawn(type, 30, 40), null);
    }
    assert.strictEqual(region.entities.size, 0);
    assert.strictEqual(logged.mock.callCount(), 2);
  });
});

describe("buildings", () => {
  for (const [type, Class, tileType, count, drop] of [
    [RegionType.House, Chest, 58, 4, 0.75],
    [RegionType.Shop, Pot, 59, 6, 1.25],
  ] as const) {
    it(`put a new ${Class.name} on each of a ${type}'s tiles for one`, () => {
      const building = new Region("overworld,field:0:0", type, 1, 1);
      clearInterval(building.ticker);

      const expected: Array<[x: number, y: number]> = [];
      building.terrain.tiles.forEach((tile, i) => {
        if (tile === tileType) {
          const row = Math.floor(i / building.width);
          expected.push([i % building.width, row + drop]);
        }
      });
      const standing = [...building.entities]
        .filter((entity) => entity instanceof Class)
        .map(({ x, y }) => [x, y]);
      assert.strictEqual(standing.length, count);
      assert.deepStrictEqual(standing, expected);
    });
  }
});

describe("players among other entities", () => {
  it("a player's sword kills a sheep, whose meat they can then take", () => {
    const { region, tick, place } = world;
    const { player, ofType, say, goTo } = join();
    const sheep = place(new Sheep(region), 50, 50);
    // High rolls: it drops meat, and the meat lands to the bottom right.
    sheep.rng.uniform = () => 0.9;

    say({ type: "use", slot: 0 });
    tick();
    assert.strictEqual(sheep.vitals.health, 10);
    assert.ok(
      ofType("particles").some(({ macro }) => macro === "bloodspatter"),
    );
    assert.strictEqual(sheep.behavior.current.kind, "fleeing");

    // It gets a head start on us.
    tick(SWING_TICKS - 1);
    goTo(sheep.x, sheep.y);
    say({ type: "use", slot: 0 });
    tick();
    assert.ok(sheep.gone);
    const { eid } = sheep;
    assert.deepStrictEqual(ofType("entityDied"), [
      { type: "entityDied", origin: eid },
    ]);
    assert.deepStrictEqual(ofType("entityRemoved"), [
      { type: "entityRemoved", origin: eid },
    ]);

    const [meat] = [...region.entities].filter((e) => e instanceof Item);
    assert.strictEqual(meat!.code, "f5");
    assert.ok(ofType("entityAdded").some(({ entity }) => entity.code === "f5"));

    const before = carried(player, "f5");
    goTo(meat!.x, meat!.y);
    tick();
    assert.strictEqual(carried(player, "f5"), before + 1);
    assert.ok(!region.entities.has(meat!));
    assert.ok(ofType("inventory").length > 0);
  });

  it("a wolf runs a player down and bites, and dies to four swings", () => {
    const { region, tick, place } = world;
    const { player, ofType, say, goTo } = join();
    // Open ground; the middle of the region is full of rocks.
    goTo(60, 50);
    const wolf = place(new Wolf(region), 64, 50);

    // It covers 0.3 tiles a tick, so it should be here well before this runs out.
    for (let i = 0; i < 15 && player.vitals.full; i++) {
      tick();
    }
    assert.ok(Math.abs(wolf.x - player.x) <= 1, `wolf is at ${wolf.x}`);
    assert.deepStrictEqual(ofType("health"), [{ type: "health", health: 90 }]);

    for (let swing = 1; swing <= 4; swing++) {
      assert.ok(!wolf.gone, `dead before swing ${swing}`);
      // Hurt enough, it runs, and has to be caught up with.
      goTo(wolf.x, wolf.y);
      say({ type: "use", slot: 0 });
      tick(SWING_TICKS);
    }
    assert.ok(wolf.gone);
    assert.ok([...region.entities].some((e) => e instanceof Item));
  });

  it("a player can hit whatever is close enough to bite them", () => {
    const { region, tick, place } = world;
    const { player, say } = join();
    const { x, y } = player;
    for (const [dx, dy] of [
      [1, 0],
      [0.7, 0.7],
      [0, 1],
      [-0.7, 0.7],
      [-1, 0],
      [-0.7, -0.7],
      [0, -1],
      [0.7, -0.7],
    ] as const) {
      const near = place(new Wolf(region), x + dx, y + dy);
      const far = place(new Wolf(region), x + dx * 2, y + dy * 2);
      // Struck before either has had a turn to move.
      say({ type: "use", slot: 0 });
      tick();
      assert.ok(!near.vitals.full, `missed one at ${dx},${dy}`);
      assert.ok(far.vitals.full, `hit one at ${dx * 2},${dy * 2}`);
      region.remove(near);
      region.remove(far);
      tick(SWING_TICKS - 1);
    }
  });

  it("a tickle does a player no harm, unlike a blow from a real weapon", () => {
    const { region, tick } = world;
    const { player, messages, ofType } = join();
    const { x, y } = middleOf(player);
    const strike = (weapon: string | null) =>
      region.broadcast({ type: "attack", origin: "e", x, y, weapon });

    strike(TICKLING_FINGERS);
    tick();
    assert.strictEqual(player.health, MAX_HEALTH);
    assert.deepStrictEqual(messages, [], "no blood, no grunt, no word of it");

    strike(SOLDIER_WEAPON);
    tick();
    strike(null);
    tick();
    assert.strictEqual(player.health, MAX_HEALTH - 20);
    assert.strictEqual(ofType("particles").length, 2);
  });

  it("a zombie hunts a player too, but takes eight swings", () => {
    const { region, tick, place } = world;
    const { player, say, goTo } = join();
    player.setInvulnerable(true);
    goTo(60, 50);
    const zombie = place(new Zombie(region), 64, 50);
    tick(20);
    assert.ok(!player.vitals.full);

    for (let swing = 1; swing <= 8; swing++) {
      assert.ok(!zombie.gone, `died before swing ${swing}`);
      say({ type: "use", slot: 0 });
      tick(SWING_TICKS);
    }
    assert.ok(zombie.gone);
    assert.ok(![...region.entities].some((e) => e instanceof Item));
  });

  it("a player breaks a chest open, one item per swing", () => {
    const { region, tick, place } = world;
    const { player, ofType, say, goTo } = join();
    const chest = place(new Chest(region), 60, 60);
    chest.give("p1");
    chest.give("p2");
    goTo(60, 60.5);

    say({ type: "use", slot: 0 });
    tick(SWING_TICKS);
    assert.ok(!chest.gone);
    say({ type: "use", slot: 0 });
    tick();
    assert.ok(chest.gone);
    assert.ok(ofType("sound").some(({ sound }) => sound === "chest_smash"));

    goTo(60, 61);
    tick();
    assert.deepStrictEqual(
      [carried(player, "p1"), carried(player, "p2")],
      [1, 1],
    );
  });

  it("a player breaks a pot, and takes or wakes what was in it", () => {
    const { region, tick, place } = world;
    const { player, ofType, say, goTo } = join();
    const loot = place(new Pot(region, 0), 60, 60);
    loot.hide({ item: "p4" });
    const trap = place(new Pot(region, 0), 70, 70);
    trap.hide({ ambush: EntityType.sheep });

    goTo(60, 60);
    say({ type: "use", slot: 0 });
    tick(2);
    assert.ok(loot.gone);
    assert.ok(ofType("sound").some(({ sound }) => sound === "pot_smash"));
    assert.strictEqual(carried(player, "p4"), 1);

    tick(SWING_TICKS - 2);
    goTo(70, 70);
    say({ type: "use", slot: 0 });
    tick();
    assert.ok(trap.gone);
    const sheep = [...region.entities].find((e) => e instanceof Sheep)!;
    tick();
    assert.strictEqual(sheep.vitals.health, 10, "the blow is passed on");
  });

  it("a player sees and hears what a new entity does", () => {
    const { region, tick, place } = world;
    const { ofType } = join();
    const sheep = place(new Sheep(region), 50, 50);
    assert.strictEqual(ofType("entityAdded").length, 1);

    // Long enough for a stroll and a bleat.
    tick(210);
    const updates = ofType("entityUpdated");
    assert.ok(updates.length > 0);
    assert.ok(updates.every(({ origin }) => origin === sheep.eid));
    const movements = updates.map(({ changes }) => changes.movement);
    assert.ok(movements.includes("sheepBounce"));
    assert.ok(movements.includes(null));
    assert.ok(ofType("sound").some(({ sound }) => sound === "bleat"));
  });

  it("a player who arrives late sees which way things are going", () => {
    const { region, place } = world;
    const sheep = place(new Sheep(region), 50, 50);
    sheep.movement.start(-1, 1);

    const client = new FakeClient();
    new Player(client);
    const [{ entity }] = client.ofType("entityAdded") as [
      OfType<ServerMessage, "entityAdded">,
    ];
    const { velocity, direction, movement } = entity;
    assert.deepStrictEqual(velocity, [-1, 1]);
    assert.deepStrictEqual(direction, [-1, 1]);
    assert.strictEqual(movement, "sheepBounce");
  });

  it("a dropped item can be picked up again, but not by a chest", () => {
    const { region, tick, place } = world;
    const { player, say, goTo } = join();
    place(new Chest(region), 52, 48);
    goTo(52, 47);
    const swords = () => carried(player, "wsw.sharp.12");
    assert.strictEqual(swords(), 1);

    say({ type: "drop" });
    tick(3);
    const [sword] = [...region.entities].filter((e) => e instanceof Item);
    assert.strictEqual(sword!.code, "wsw.sharp.12");
    assert.deepStrictEqual([sword!.x, sword!.y], [52, 48]);
    assert.strictEqual(swords(), 0);

    goTo(52, 48);
    tick(20);
    assert.strictEqual(swords(), 1);
  });
});
