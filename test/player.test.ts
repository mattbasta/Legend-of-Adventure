import { afterEach, beforeEach, describe, it } from "node:test";
import * as assert from "assert";

import { SOLDIER_WEAPON, TICKLING_FINGERS } from "../src/entities/constants.ts";
import { cooldownOf } from "../src/entities/entity.ts";
import { Item } from "../src/entities/item.ts";
import { THROWER_PICK_UP_DELAY_MS } from "../src/entities/item.ts";
import { MAX_HEALTH, Player, PLAYER_SPEED } from "../src/entities/player.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { Wolf } from "../src/entities/species/wolf.ts";
import { middleOf, type Point } from "../src/geometry.ts";
import { disposeAllRegions, getRegion, type Region } from "../src/regions.ts";
import { FakeClient } from "./support/fakeClient.ts";

const TICK_MS = 100;
const SPAWN = "overworld,field:0:0";

let now: number;
beforeEach(() => {
  now = 0;
});
afterEach(disposeAllRegions);

/** A real region with nobody in it, that ticks only when a test says so. */
function emptyRegion(x = 0, y = 0): Region {
  const region = getRegion("overworld", "field", x, y)!;
  quieten(region);
  return region;
}
function quieten(region: Region) {
  clearInterval(region.ticker);
  region.clock = () => now;
  for (const entity of region.entities) {
    region.remove(entity);
  }
}

function tick(region: Region, times = 1) {
  for (let i = 0; i < times; i++) {
    now += TICK_MS;
    region.tick();
  }
}

/** A player, and the client it belongs to. */
function join() {
  const client = new FakeClient();
  return Object.assign(client, { player: new Player(client) });
}

const strike = (
  region: Region,
  { x, y }: Point,
  weapon: string | null = null,
) => region.broadcast({ type: "attack", origin: "foe", x, y, weapon });

const carrying = ({ inventory }: Player) => inventory.slots.filter(Boolean);
const itemsIn = (region: Region) =>
  [...region.entities].filter((entity) => entity instanceof Item);

describe("a player's connection", () => {
  it("opens with a greeting, belongings, neighbors and a level", () => {
    const region = emptyRegion();
    region.spawn("sheep", 40, 40);
    const { ofType, order } = join();
    assert.deepStrictEqual(order(), [
      "hello",
      "inventory",
      "entityAdded",
      "level",
      "entityUpdated",
    ]);
    assert.deepStrictEqual(ofType("inventory").at(-1)?.slots, [
      { code: "wsw.sharp.12", count: 1 },
      { code: "f5", count: 2 },
      null,
      null,
      null,
    ]);
  });

  it("tells us what our voice is like, as it does everybody else", () => {
    emptyRegion();
    const alice = join();
    const bob = join();
    const { voice } = alice.player;
    assert.ok(voice);
    assert.deepStrictEqual(alice.ofType("entityUpdated"), [
      { type: "entityUpdated", origin: "local", changes: { voice } },
    ]);
    const [met] = bob.ofType("entityAdded");
    assert.deepStrictEqual(met?.entity.voice, voice);
    assert.notDeepStrictEqual(bob.player.voice, voice);
  });

  it("closes with a departure, after which nothing is sent", () => {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    bob.leave();
    assert.deepStrictEqual(alice.ofType("entityRemoved"), [
      { type: "entityRemoved", origin: bob.player.eid },
    ]);
    assert.ok(!region.entities.has(bob.player));

    bob.forget();
    bob.player.receive({
      type: "sound",
      origin: null,
      sound: "bleat",
      x: 1,
      y: 1,
    });
    assert.deepStrictEqual(bob.messages, []);
  });

  it("ignores what makes no sense where it stands", () => {
    emptyRegion();
    const { player, say, goTo } = join();
    const bob = join();
    bob.forget();
    goTo(-1, 40);
    goTo(40, 101);
    say({ type: "use", slot: 4 });
    say({ type: "use", slot: 400 });
    assert.deepStrictEqual([player.x, player.y], [50, 50]);
    assert.deepStrictEqual(bob.messages, []);
  });

  it("passes chat on to others, from where the speaker stands", () => {
    emptyRegion();
    const alice = join();
    const bob = join();
    alice.goTo(41, 42);
    alice.forget();
    alice.chat("hello there\nworld");
    assert.deepStrictEqual(bob.ofType("chat"), [
      {
        type: "chat",
        origin: alice.player.eid,
        x: 41,
        y: 42,
        text: "hello there\nworld",
      },
    ]);
    assert.deepStrictEqual(alice.ofType("chat"), []);
  });

  it("cycles, drops and picks up", () => {
    const region = emptyRegion();
    const { player, say, goTo } = join();
    say({ type: "cycle", to: "forward" });
    assert.deepStrictEqual(carrying(player), ["f5", "wsw.sharp.12"]);

    goTo(40, 40);
    say({ type: "drop" });
    const [food] = itemsIn(region);
    assert.deepStrictEqual([food!.x, food!.y], [40, 41]);
    assert.strictEqual(player.inventory.counts[0], 1);

    goTo(40, 41);
    tick(region, THROWER_PICK_UP_DELAY_MS / 100);
    assert.strictEqual(player.inventory.counts[0], 2);
    assert.deepStrictEqual(itemsIn(region), []);
  });

  it("throws at a wall without catching it again at once", () => {
    const region = emptyRegion();
    const { player, say, goTo } = join();
    // The spawn town has a pot right below where players start out.
    goTo(50, 50);
    assert.ok(region.hitmap.get(50, 50));
    say({ type: "drop" });
    const [sword] = itemsIn(region);
    assert.deepStrictEqual([sword!.x, sword!.y], [50, 50]);

    tick(region, THROWER_PICK_UP_DELAY_MS / 100 - 1);
    assert.deepStrictEqual(carrying(player), ["f5"]);
    tick(region);
    assert.deepStrictEqual(carrying(player), ["f5", "wsw.sharp.12"]);
  });

  it("throws things for others to catch right away", () => {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    alice.goTo(40, 40);
    bob.goTo(40, 41);
    alice.say({ type: "drop" });
    tick(region);
    assert.strictEqual(bob.player.inventory.counts[0], 2);
    assert.deepStrictEqual(itemsIn(region), []);
  });

  it("swings no more than once per cooldown, however often it is told to", () => {
    const region = emptyRegion();
    const { player, say, chat } = join();
    const swings: string[] = [];
    region.broadcast = (event) => {
      if (event.type === "attack") swings.push(event.weapon!);
    };
    chat("/giv wsw.plain.1");
    assert.strictEqual(player.inventory.slots[2], "wsw.plain.1");

    say({ type: "use", slot: 0 });
    say({ type: "use", slot: 0 });
    now += cooldownOf("wsw.sharp.12") - 1;
    say({ type: "use", slot: 0 });
    say({ type: "use", slot: 2 });
    assert.deepStrictEqual(swings, ["wsw.sharp.12"], "too soon, either sword");

    // What was refused does not count as a swing, or this would be too soon.
    now += 1;
    say({ type: "use", slot: 2 });
    say({ type: "use", slot: 0 });
    assert.deepStrictEqual(swings, ["wsw.sharp.12", "wsw.plain.1"]);
  });

  it("eats and drinks without waiting for its sword, or the reverse", () => {
    const region = emptyRegion();
    const { player, say, chat } = join();
    let swings = 0;
    const broadcast = region.broadcast.bind(region);
    region.broadcast = (event) => {
      if (event.type === "attack") swings++;
      broadcast(event);
    };
    chat("/giv p1");
    player.setHealth(10);

    say({ type: "use", slot: 1 });
    say({ type: "use", slot: 0 });
    say({ type: "use", slot: 1 });
    assert.strictEqual(swings, 1, "the food did not hold up the sword");
    assert.strictEqual(player.health, MAX_HEALTH, "nor the sword the food");
    assert.deepStrictEqual(carrying(player), ["wsw.sharp.12", "p1"]);
    say({ type: "use", slot: 1 });
    assert.deepStrictEqual(carrying(player), ["wsw.sharp.12"]);
  });

  it("uses any slot where it is, without reordering the others", () => {
    emptyRegion();
    const { player, say, chat } = join();
    for (const code of ["p1", "p2", "wsw.plain.1"]) chat(`/giv ${code}`);
    const before = ["wsw.sharp.12", "f5", "p1", "p2", "wsw.plain.1"];
    assert.deepStrictEqual(player.inventory.slots, before);

    say({ type: "use", slot: 4 });
    assert.deepStrictEqual(player.inventory.slots, before);
    // The rest close up behind the last of something.
    say({ type: "use", slot: 2 });
    assert.deepStrictEqual(player.inventory.slots, [
      "wsw.sharp.12",
      "f5",
      "p2",
      "wsw.plain.1",
      null,
    ]);
  });

  it("eats when hurt, and saves the food when not", () => {
    emptyRegion();
    const { player, say, forget, ofType } = join();
    const bob = join();
    say({ type: "use", slot: 1 });
    assert.strictEqual(player.inventory.counts[1], 2);

    player.setHealth(10);
    forget();
    say({ type: "use", slot: 1 });
    assert.deepStrictEqual(ofType("health"), [{ type: "health", health: 85 }]);
    assert.strictEqual(player.inventory.counts[1], 1);
    const crumbs = {
      type: "particles",
      macro: "eatfood",
      count: 10,
      x: 0.5,
      y: -0.5,
    } as const;
    assert.deepStrictEqual(ofType("particles"), [
      { ...crumbs, origin: null, on: "local" },
    ]);
    const { eid } = player;
    assert.deepStrictEqual(bob.ofType("particles"), [
      { ...crumbs, origin: eid, on: eid },
    ]);
  });
});

describe("effects", () => {
  const effects = (client: FakeClient) =>
    client.ofType("effect").map(({ effect }) => effect);

  it("wear off", () => {
    const region = emptyRegion();
    const client = join();
    client.player.setEffect("flip", 1_000);
    assert.deepStrictEqual(effects(client), ["flip"]);
    tick(region, 9);
    assert.deepStrictEqual(effects(client), ["flip"]);
    tick(region, 5);
    assert.deepStrictEqual(effects(client), ["flip", null]);
  });

  it("last as long as the newest one, or for good if a cheat's", () => {
    const region = emptyRegion();
    const client = join();
    client.player.setEffect("flip", 1_000);
    tick(region, 5);
    client.player.setEffect("drained", 1_000);
    tick(region, 7);
    assert.ok(!effects(client).includes(null), "the first must not end it");
    client.player.showEffect("blindness");
    tick(region, 20);
    assert.ok(!effects(client).includes(null));
  });
});

describe("potions", () => {
  it("do something for six to twelve seconds", () => {
    const region = emptyRegion();
    const client = join();
    client.player.giveItem("p1");
    const slot = client.player.inventory.slots.indexOf("p1");
    client.say({ type: "use", slot });
    const effects = () => client.ofType("effect").map(({ effect }) => effect);
    assert.strictEqual(effects().length, 1);
    tick(region, 58);
    assert.ok(!effects().includes(null));
    tick(region, 64);
    assert.deepStrictEqual(effects().slice(1), [null]);
  });
});

describe("what players are told about each other", () => {
  it("is enough to draw them by, whoever came first", () => {
    emptyRegion();
    const alice = join();
    alice.say({
      type: "move",
      x: 40,
      y: 41,
      velocity: [-1, 0],
      direction: [-1, 0],
    });
    const bob = join();

    const looks = {
      type: "player",
      proto: "avatar",
      image: "avatar",
      nametag: "Player",
      speed: PLAYER_SPEED,
      width: 1,
      height: 1,
    };
    assert.deepStrictEqual(bob.ofType("entityAdded")[0]?.entity, {
      ...looks,
      eid: alice.player.eid,
      x: 40,
      y: 41,
      velocity: [-1, 0],
      direction: [-1, 0],
      voice: alice.player.voice,
    });
    assert.deepStrictEqual(alice.ofType("entityAdded")[0]?.entity, {
      ...looks,
      eid: bob.player.eid,
      x: 50,
      y: 50,
      velocity: [0, 0],
      direction: [0, 1],
      voice: bob.player.voice,
    });
  });

  it("is where they go, and not what they look like all over again", () => {
    emptyRegion();
    const alice = join();
    const bob = join();
    alice.forget();
    bob.forget();
    alice.say({
      type: "move",
      x: 40,
      y: 41,
      velocity: [1, -1],
      direction: [1, -1],
    });
    // Sending the looks as well would undo `/epu` at every turn.
    assert.deepStrictEqual(bob.ofType("entityUpdated"), [
      {
        type: "entityUpdated",
        origin: alice.player.eid,
        changes: { x: 40, y: 41, velocity: [1, -1], direction: [1, -1] },
      },
    ]);
    assert.deepStrictEqual(alice.ofType("entityUpdated"), []);
  });

  it("includes a new name, for those who come later too", () => {
    emptyRegion();
    const alice = join();
    alice.chat("/nam Alice");
    const bob = join();
    assert.strictEqual(bob.ofType("entityAdded")[0]?.entity.nametag, "Alice");
  });

  it("goes for teleporting as well, without a change of direction", () => {
    emptyRegion();
    const alice = join();
    const bob = join();
    alice.say({
      type: "move",
      x: 40,
      y: 41,
      velocity: [1, 0],
      direction: [1, 0],
    });
    bob.forget();
    alice.chat("/tel 30 31");
    assert.deepStrictEqual(bob.messages, [
      {
        type: "entityUpdated",
        origin: alice.player.eid,
        changes: { x: 30, y: 31, velocity: [0, 0], direction: [1, 0] },
      },
    ]);
  });

  it("covers blood and grunts, but never the blow itself", () => {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    bob.goTo(20, 20);
    alice.forget();
    bob.forget();
    strike(region, middleOf(alice.player));
    tick(region);

    const { eid } = alice.player;
    const blood = {
      type: "particles",
      macro: "bloodspatter",
      count: 5,
      x: 0.5,
      y: 0,
    } as const;
    const grunt = {
      type: "sound",
      sound: "hit_grunt",
      x: 50,
      y: 50,
      args: { force: 0.5 },
    } as const;
    assert.deepStrictEqual(alice.messages, [
      { ...grunt, origin: "local" },
      { ...blood, origin: null, on: "local" },
      { type: "health", health: 90 },
    ]);
    assert.deepStrictEqual(bob.messages, [
      { ...blood, origin: eid, on: eid },
      { ...grunt, origin: eid },
    ]);
  });
});

describe("where the server thinks a player is", () => {
  it("can be right at the edge, where creatures do not go", () => {
    const region = emptyRegion();
    const { player, say } = join();
    say({
      type: "move",
      x: 0.6,
      y: 0.95,
      velocity: [-1, 0],
      direction: [-1, 0],
    });
    tick(region);
    // A tick's walk is 0.75 tiles, which would be past the edge.
    assert.deepStrictEqual([player.x, player.y], [0, 0.95]);

    say({
      type: "move",
      x: 40,
      y: region.height - 0.9,
      velocity: [0, 1],
      direction: [0, 1],
    });
    tick(region);
    assert.ok(Math.abs(player.y - (region.height - 0.15)) < 1e-9);
  });

  it("is what a wolf goes by", () => {
    // Open ground, with nothing for either to walk around.
    const region = emptyRegion(3, 7);
    const { player, say, chat } = join();
    chat(`/tel 24 20 ${region.id}`);
    const wolf = new Wolf(region);
    [wolf.x, wolf.y] = [24, 25];
    region.add(wolf);
    // Walks off to the right, and never says another word about it.
    say({ type: "move", x: 24, y: 20, velocity: [1, 0], direction: [1, 0] });
    tick(region, 10);
    assert.ok(Math.abs(player.x - 31.5) < 1e-9, `player is at ${player.x}`);
    // Straight up is where the player was.
    assert.ok(wolf.x > 25 && wolf.y < 23.5, `wolf is at ${wolf.x},${wolf.y}`);
  });
});

describe("getting from one region to another", () => {
  it("slides into the region next door, and not any further", () => {
    const from = emptyRegion();
    const to = emptyRegion(1, 0);
    const { player, say, forget, messages, ofType, order } = join();
    const bob = join();
    to.spawn("sheep", 40, 40);
    say({ type: "move", x: 99, y: 50, velocity: [1, 0], direction: [1, 0] });
    forget();
    for (const [x, y] of [
      [2, 0],
      [1, 1],
      [0, -2],
    ] as const) {
      say({ type: "slide", x, y, arrival: { x: 0.5, y: 50 } });
    }
    assert.strictEqual(messages.length, 0);

    say({ type: "slide", x: 1, y: 0, arrival: { x: 0.5, y: 50 } });
    assert.strictEqual(player.region, to);
    assert.deepStrictEqual(order(), [
      "leavingLevel",
      "entityAdded",
      "entityUpdated",
      "level",
    ]);
    assert.deepStrictEqual(ofType("entityUpdated"), [
      { type: "entityUpdated", origin: "local", changes: { x: 0.5, y: 50 } },
    ]);
    // Still walking, or the server would lose track of them.
    assert.strictEqual(player.movement.velX, 1);

    assert.ok(!from.entities.has(player));
    assert.strictEqual(bob.ofType("entityRemoved").length, 1);
  });

  it("goes in through a door and comes out in front of it", () => {
    const outside = emptyRegion();
    const { player, goTo } = join();
    const door = [...outside.terrain.portals].find(({ target }) =>
      target.startsWith("house"),
    )!;
    goTo(door.x, door.y + 1.5);
    tick(outside);
    const inside = player.region;
    assert.strictEqual(inside.id, `${SPAWN},${door.target}`);
    assert.deepStrictEqual([player.x, player.y], [door.destX, door.destY]);
    quieten(inside);
    inside.add(player);

    const [exit] = inside.terrain.portals;
    goTo(exit!.x, exit!.y);
    tick(inside);
    assert.strictEqual(player.region, outside);
    assert.deepStrictEqual([player.x, player.y], [door.x, door.y + 3]);
    // And stays out.
    tick(outside, 3);
    assert.strictEqual(player.region, outside);
  });

  it("leaves behind any blow that had not landed yet", () => {
    const from = emptyRegion();
    const to = emptyRegion(1, 0);
    const { player, say } = join();
    strike(from, middleOf(player));
    // To the very same spot, one region over.
    say({ type: "slide", x: 1, y: 0, arrival: { x: player.x, y: player.y } });
    tick(to);
    assert.strictEqual(player.health, MAX_HEALTH);
  });

  it("comes in at the edge at the furthest", () => {
    emptyRegion();
    emptyRegion(1, 0);
    const { player, say } = join();
    say({ type: "slide", x: 1, y: 0, arrival: { x: -5, y: 1e9 } });
    const { width, height } = player.region;
    assert.deepStrictEqual([player.x, player.y], [0, height]);
    assert.ok(width > 0);
  });

  it("stays out of the ether, of which there is nothing to show", () => {
    const region = emptyRegion();
    const { player, chat, forget, messages } = join();
    for (const id of ["ether,field:0:0", "ether,field:0:0,shop:0:0:0"]) {
      forget();
      chat(`/tel 10 10 ${id}`);
      assert.strictEqual(player.region, region, id);
      assert.deepStrictEqual(
        messages.map((message) => message.type === "chat" && message.text),
        ["No such region"],
      );
    }
  });
});

describe("a player's health", () => {
  it("goes by what the weapon is worth, so a tickle does nothing", () => {
    const region = emptyRegion();
    const { player, forget, messages } = join();
    const spot = middleOf(player);
    forget();
    strike(region, spot, TICKLING_FINGERS);
    tick(region);
    assert.strictEqual(player.health, MAX_HEALTH);
    assert.deepStrictEqual(messages, [], "no blood, no grunt, no word of it");

    strike(region, spot, SOLDIER_WEAPON);
    strike(region, spot);
    strike(region, { x: spot.x + 2, y: spot.y });
    tick(region);
    assert.deepStrictEqual(messages.at(-1), { type: "health", health: 80 });
  });

  it("is lost to another player's sword, but not to one's own", () => {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    alice.say({ type: "use", slot: 0 });
    tick(region);
    assert.strictEqual(alice.player.health, MAX_HEALTH);
    assert.strictEqual(bob.player.health, MAX_HEALTH - 10);
  });

  it("runs out in god mode without killing", () => {
    const region = emptyRegion();
    const { player, chat, ofType } = join();
    chat("/god on");
    for (let i = 0; i < 12; i++) {
      strike(region, middleOf(player));
      tick(region);
    }
    assert.strictEqual(player.health, 0);
    assert.strictEqual(ofType("health").at(-1)?.health, 0);
    assert.deepStrictEqual(ofType("youDied"), []);
    assert.deepStrictEqual(carrying(player), ["wsw.sharp.12", "f5"]);

    chat("/god off");
    assert.strictEqual(player.health, 10);
    strike(region, middleOf(player));
    tick(region);
    assert.strictEqual(ofType("youDied").length, 1, "mortal again");
  });
});

describe("dying", () => {
  it("leaves everything there, and starts over in the spawn region", () => {
    const spawn = emptyRegion();
    const away = emptyRegion(3, 7);
    const { player, chat, forget, ofType, order } = join();
    const bob = join();
    bob.chat("/tel 40 40 overworld,field:3:7");
    chat("/tel 24 20 overworld,field:3:7");
    player.setHealth(10);
    forget();
    bob.forget();

    strike(away, middleOf(player));
    tick(away);

    assert.strictEqual(player.region, spawn);
    assert.deepStrictEqual([player.x, player.y], [50, 50]);
    assert.strictEqual(player.health, MAX_HEALTH);
    assert.deepStrictEqual(carrying(player), []);
    assert.deepStrictEqual(
      ofType("health").map(({ health }) => health),
      [0, MAX_HEALTH],
    );
    assert.deepStrictEqual(order().slice(-5), [
      "leavingLevel",
      "entityUpdated",
      "level",
      "youDied",
      "health",
    ]);
    assert.deepStrictEqual(ofType("entityUpdated"), [
      { type: "entityUpdated", origin: "local", changes: { x: 50, y: 50 } },
    ]);

    // Every last item, the stacked ones included, within reach of the body.
    const dropped = itemsIn(away);
    assert.deepStrictEqual(dropped.map(({ code }) => code).sort(), [
      "f5",
      "f5",
      "wsw.sharp.12",
    ]);
    assert.ok(
      dropped.every(
        ({ x, y }) => Math.abs(x - 24) <= 1.5 && Math.abs(y - 20) <= 1.5,
      ),
    );
    assert.deepStrictEqual(itemsIn(spawn), []);

    // Others see a burst and a departure.
    const { eid } = player;
    assert.deepStrictEqual(bob.ofType("particles").at(-1), {
      type: "particles",
      origin: eid,
      macro: "deathflake",
      count: 25,
      x: 24,
      y: 20,
      on: null,
    });
    assert.strictEqual(bob.ofType("entityRemoved").length, 1);
    // They would remove us on this, and in the spawn region we stay put.
    assert.deepStrictEqual(bob.ofType("entityDied"), []);
  });

  it("in the spawn region keeps the player on everyone's screen", () => {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    alice.goTo(20, 20);
    alice.forget();
    bob.forget();
    alice.chat("/hea 0");
    assert.deepStrictEqual(bob.order(), [
      "particles",
      "entityAdded",
      "entityUpdated",
    ]);
    const { x, y } = bob.ofType("entityUpdated")[0]!.changes;
    assert.deepStrictEqual([x, y], [50, 50]);
    // The three items, and Bob.
    assert.strictEqual(alice.ofType("entityAdded").length, 3 + 4);
    assert.strictEqual(itemsIn(region).length, 3);
    assert.strictEqual(alice.ofType("youDied").length, 1);
  });

  it("forgets which door the player had come in by", () => {
    const outside = emptyRegion();
    const { player, chat, goTo } = join();
    const door = [...outside.terrain.portals].find(({ target }) =>
      target.startsWith("house"),
    )!;
    goTo(door.x, door.y + 1.5);
    tick(outside);
    const inside = player.region;
    chat("/hea 0");
    assert.strictEqual(player.region, outside);

    // Back in by other means, there is no doorstep on record to return to.
    quieten(inside);
    const [exit] = inside.terrain.portals;
    chat(`/tel ${exit!.x} ${exit!.y} ${inside.id}`);
    tick(inside);
    assert.strictEqual(player.region, outside);
    assert.deepStrictEqual([player.x, player.y], [exit!.destX, exit!.destY]);
  });

  it("by a wolf's teeth takes ten bites", () => {
    const region = emptyRegion(3, 7);
    const { player, chat, ofType } = join();
    chat("/tel 24 20 overworld,field:3:7");
    region.spawn("wolf", 26, 20);
    for (let i = 0; i < 300 && player.region === region; i++) {
      tick(region);
    }
    assert.strictEqual(ofType("youDied").length, 1);
    assert.strictEqual(ofType("particles").length, 10);
    assert.strictEqual(player.region.id, SPAWN);
    assert.ok(![...region.entities].some((entity) => entity === player));
  });
});

describe("what a player can be heard doing", () => {
  /** Alice, whom everything is about, and Bob, who is in the same region. */
  function pair() {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    alice.goTo(40, 40);
    bob.goTo(30, 30);
    return { region, alice, bob };
  }
  const heard = ({ ofType }: FakeClient) =>
    ofType("sound").map(({ sound, x, y }) => [sound, x, y]);

  it("is a swing, for everybody, unless it came too soon", () => {
    const { alice, bob } = pair();
    const swing = () => alice.say({ type: "use", slot: 0 });
    swing();
    const first = [["weapon_swing", 40, 40]];
    assert.deepStrictEqual(heard(alice), first);
    assert.deepStrictEqual(heard(bob), first);

    now += cooldownOf("wsw.sharp.12") - 1;
    swing();
    assert.deepStrictEqual(heard(alice), first, "refused");
    assert.deepStrictEqual(heard(bob), first, "refused");

    now += 1;
    swing();
    assert.strictEqual(heard(alice).length, 2);
    assert.strictEqual(heard(bob).length, 2);
  });

  it("is how heavy their weapon is, and that it was them", () => {
    const { alice, bob } = pair();
    alice.chat("/giv wha.plain.1");
    alice.say({ type: "use", slot: 2 });
    const swing = {
      type: "sound",
      sound: "weapon_swing",
      x: 40,
      y: 40,
      args: { weight: 1 },
    };
    assert.deepStrictEqual(alice.ofType("sound"), [
      { ...swing, origin: "local" },
    ]);
    assert.deepStrictEqual(bob.ofType("sound"), [
      { ...swing, origin: alice.player.eid },
    ]);
  });

  it("is a meal, but not one that was saved for later", () => {
    const { alice, bob } = pair();
    alice.say({ type: "use", slot: 1 });
    assert.deepStrictEqual(heard(alice), [], "not hungry");

    alice.player.setHealth(10);
    alice.say({ type: "use", slot: 1 });
    assert.deepStrictEqual(heard(alice), [["eat", 40, 40]]);
    assert.deepStrictEqual(heard(bob), [["eat", 40, 40]]);
  });

  it("is a potion", () => {
    const { alice, bob } = pair();
    alice.chat("/giv p1");
    alice.say({ type: "use", slot: 2 });
    assert.deepStrictEqual(heard(alice), [["potion", 40, 40]]);
    assert.deepStrictEqual(heard(bob), [["potion", 40, 40]]);
  });

  it("is dropping something and picking it up, but not with empty hands", () => {
    const { region, alice, bob } = pair();
    alice.say({ type: "drop" });
    const dropped = ["item_drop", 40, 40];
    assert.deepStrictEqual(heard(alice), [dropped]);

    alice.goTo(40, 41);
    tick(region, THROWER_PICK_UP_DELAY_MS / TICK_MS);
    assert.deepStrictEqual(heard(alice), [dropped, ["item_pickup", 40, 41]]);
    assert.deepStrictEqual(heard(bob), heard(alice));

    alice.player.inventory.clear();
    alice.forget();
    alice.say({ type: "drop" });
    assert.deepStrictEqual(heard(alice), []);
  });

  it("is not what is in the inventory", () => {
    const { alice, bob } = pair();
    alice.say({ type: "cycle", to: "forward" });
    assert.deepStrictEqual([...heard(alice), ...heard(bob)], []);
  });

  it("is a door, at both ends of it, but only once for whoever uses it", () => {
    const { region, alice, bob } = pair();
    const carol = join();
    const door = [...region.terrain.portals].find(({ target }) =>
      target.startsWith("house"),
    )!;
    const house = `${SPAWN},${door.target}`;
    carol.chat(`/tel 20 40 ${house}`);
    quieten(carol.player.region);
    carol.player.region.add(carol.player);
    for (const { forget } of [alice, bob, carol]) forget();

    alice.goTo(door.x, door.y + 1.5);
    tick(region);
    assert.strictEqual(alice.player.region.id, house);
    const outside = ["door", door.x, door.y + 1.5];
    assert.deepStrictEqual(heard(alice), [outside]);
    assert.deepStrictEqual(heard(bob), [outside]);
    assert.deepStrictEqual(heard(carol), [["door", door.destX, door.destY]]);
    // While the client still knows where it is, or it would seem far away.
    const { messages } = alice;
    const types = messages.map(({ type }) => type);
    assert.ok(types.indexOf("sound") < types.indexOf("leavingLevel"));
  });

  it("is a portal on the way into a dungeon and out of it", () => {
    const { alice } = pair();
    const field = emptyRegion(1, 0);
    alice.chat("/tel 40 40 overworld,field:1:0");
    const way = [...field.terrain.portals].find(({ target }) =>
      target.startsWith("dungeon"),
    )!;
    alice.goTo(way.x, way.y + 1);
    tick(field);
    const dungeon = alice.player.region;
    assert.strictEqual(dungeon.type, "dungeon");
    quieten(dungeon);
    dungeon.add(alice.player);

    const exit = [...dungeon.terrain.portals].find((p) => p.target === "..")!;
    alice.goTo(exit.x, exit.y + 1);
    tick(dungeon);
    assert.strictEqual(alice.player.region, field);
    assert.deepStrictEqual(
      heard(alice).map(([sound]) => sound),
      ["portal", "portal"],
    );
  });

  it("is not walking into the next field, or teleporting", () => {
    const { alice, bob } = pair();
    const next = emptyRegion(1, 0);
    alice.say({ type: "slide", x: 1, y: 0, arrival: { x: 0.5, y: 40 } });
    assert.strictEqual(alice.player.region, next);
    alice.chat(`/tel 40 40 ${SPAWN}`);
    assert.deepStrictEqual([...heard(alice), ...heard(bob)], []);
  });
});

describe("picking things up", () => {
  it("is for players alone", () => {
    const region = emptyRegion();
    assert.strictEqual(new Sheep(region).pickUp("f5"), false);
    assert.strictEqual(join().player.pickUp("f5"), true);
  });

  it("is quiet when there is no room", () => {
    emptyRegion();
    const { player, chat, forget, messages } = join();
    for (const code of ["p1", "p2", "p3"]) chat(`/giv ${code}`);
    forget();
    assert.strictEqual(player.pickUp("p4"), false);
    assert.deepStrictEqual(messages, []);
  });
});
