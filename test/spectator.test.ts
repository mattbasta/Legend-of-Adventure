import { afterEach, beforeEach, describe, it } from "node:test";
import * as assert from "assert";

import { Player } from "../src/entities/player.ts";
import { disposeAllRegions, getRegion, type Region } from "../src/regions.ts";
import { CloseCode } from "../src/shared/closeCodes.ts";
import { LOCAL_EID } from "../src/shared/localEid.ts";
import { PROTOCOL_VERSION } from "../src/shared/protocolVersion.ts";
import { Spectator } from "../src/spectator.ts";
import { FakeClient } from "./support/fakeClient.ts";

const TICK_MS = 100;

let now: number;
beforeEach(() => {
  now = 0;
});
afterEach(disposeAllRegions);

/** A real region with nobody in it, that ticks only when a test says so. */
function emptyRegion(x = 0, y = 0): Region {
  const region = getRegion("overworld", "field", x, y)!;
  clearInterval(region.ticker);
  region.clock = () => now;
  for (const entity of region.entities) {
    region.remove(entity);
  }
  return region;
}

function tick(region: Region) {
  now += TICK_MS;
  region.tick();
}

/** A player, and the client it belongs to. */
function join() {
  const client = new FakeClient();
  return Object.assign(client, { player: new Player(client) });
}

function spectate(eid: string) {
  const client = new FakeClient();
  new Spectator(client, eid);
  return client;
}

/** Where a spectator last heard that the player it watches is. */
const lastSeen = (spectator: FakeClient) =>
  spectator
    .ofType("entityUpdated")
    .filter(({ origin }) => origin === LOCAL_EID)
    .at(-1)?.changes;

describe("a player's eid", () => {
  it("is not to be guessed, unlike those that seed what NPCs do", () => {
    const region = emptyRegion();
    const eids = [join().player.eid, join().player.eid];
    for (const eid of eids) {
      assert.match(eid, /^e\d+-[a-z2-9]{8}$/);
      const { closed } = spectate(eid.split("-")[0]!);
      assert.strictEqual(closed?.code, CloseCode.noSuchPlayer);
    }
    assert.notStrictEqual(eids[0]!.split("-")[1], eids[1]!.split("-")[1]);
    assert.match(region.spawn("sheep", 40, 40)!, /^e\d+$/);
  });
});

describe("whoever watches a player", () => {
  it("hears that it is gone, even if it was before", () => {
    emptyRegion();
    const alice = join();
    alice.leave();
    const heard: string[] = [];
    alice.player.watch({
      see: ({ type }) => heard.push(type),
      playerLeft: () => heard.push("left"),
    });
    assert.deepStrictEqual(heard, ["left"]);
  });
});

describe("a spectator", () => {
  it("arriving late learns how things stand", () => {
    const region = emptyRegion();
    const sheep = region.spawn("sheep", 40, 40);
    const alice = join();
    alice.chat("/nam Alice");
    alice.chat("/efx flip");
    alice.say({
      type: "move",
      x: 41,
      y: 42,
      velocity: [1, 0],
      direction: [1, 0],
    });

    const spectator = spectate(alice.player.eid);
    assert.deepStrictEqual(spectator.order(), [
      "hello",
      "entityAdded",
      "entityUpdated",
      "effect",
      "level",
    ]);
    assert.strictEqual(spectator.ofType("hello")[0]!.version, PROTOCOL_VERSION);
    // The player it watches is not among the others.
    assert.deepStrictEqual(
      spectator.ofType("entityAdded").map(({ entity }) => entity.eid),
      [sheep],
    );
    const { x, y, velocity, direction, nametag, image } = lastSeen(spectator)!;
    assert.deepStrictEqual(
      { x, y, velocity, direction, nametag, image },
      {
        x: 41,
        y: 42,
        velocity: [1, 0],
        direction: [1, 0],
        nametag: "Alice",
        image: "avatar",
      },
    );
    assert.strictEqual(spectator.ofType("effect")[0]!.effect, "flip");
    assert.deepStrictEqual(spectator.ofType("level"), [
      alice.ofType("level").at(-1),
    ]);
  });

  it("sees what the player does, once, which its own client is not told", () => {
    emptyRegion();
    const alice = join();
    const spectator = spectate(alice.player.eid);
    spectator.forget();
    alice.forget();

    alice.goTo(41, 42);
    alice.chat("hello");
    assert.deepStrictEqual(alice.messages, []);
    assert.deepStrictEqual(spectator.messages, [
      {
        type: "entityUpdated",
        origin: LOCAL_EID,
        changes: { x: 41, y: 42, velocity: [0, 0], direction: [0, 1] },
      },
      { type: "chat", origin: LOCAL_EID, x: 41, y: 42, text: "hello" },
    ]);

    spectator.forget();
    alice.chat("/nam Alice");
    assert.deepStrictEqual(spectator.messages, [
      {
        type: "entityUpdated",
        origin: LOCAL_EID,
        changes: { nametag: "Alice" },
      },
    ]);
  });

  it("sees effects come and go, and what the player does to its looks", () => {
    emptyRegion();
    const alice = join();
    const spectator = spectate(alice.player.eid);
    spectator.forget();
    for (const command of ["/efx flip", "/efc", "/epu image wolf"]) {
      alice.chat(command);
    }
    assert.deepStrictEqual(spectator.messages, [
      { type: "effect", effect: "flip" },
      { type: "effect", effect: null },
      {
        type: "entityOverridden",
        origin: LOCAL_EID,
        key: "image",
        value: "wolf",
      },
    ]);
  });

  it("sees and hears what goes on around the player", () => {
    const region = emptyRegion();
    const alice = join();
    const spectator = spectate(alice.player.eid);
    const bob = join();
    spectator.forget();

    bob.goTo(45, 45);
    bob.chat("hi");
    bob.leave();
    region.broadcast({
      type: "sound",
      origin: null,
      sound: "bleat",
      x: 1,
      y: 1,
    });
    assert.deepStrictEqual(spectator.order(), [
      "entityUpdated",
      "chat",
      "entityRemoved",
      "sound",
    ]);
    assert.strictEqual(spectator.ofType("chat")[0]!.origin, bob.player.eid);
  });

  it("sees the player get hurt, but not how healthy it is", () => {
    const region = emptyRegion();
    const { player } = join();
    const spectator = spectate(player.eid);
    spectator.forget();
    const { x, y } = player;
    region.broadcast({ type: "attack", origin: "foe", x, y, weapon: null });
    tick(region);
    assert.ok(player.health < 100);
    assert.deepStrictEqual(spectator.order(), ["particles", "sound"]);
    assert.strictEqual(spectator.ofType("particles")[0]!.on, LOCAL_EID);
  });

  it("is told nothing that is only for whoever is playing", () => {
    emptyRegion();
    const alice = join();
    const spectator = spectate(alice.player.eid);
    alice.chat("/giv f5");
    alice.chat("/hea 50");
    alice.chat("/get #health");
    alice.say({ type: "cycle", to: "forward" });
    assert.ok(alice.ofType("chat").length);
    for (const type of ["inventory", "health", "chat"] as const) {
      assert.deepStrictEqual(spectator.ofType(type), []);
    }
  });

  it("follows the player into other regions, and hears no more of the last", () => {
    const from = emptyRegion();
    const to = emptyRegion(1, 0);
    const wolf = to.spawn("wolf", 10, 10)!;
    const { player, say } = join();
    const spectator = spectate(player.eid);
    say({ type: "move", x: 98, y: 40, velocity: [1, 0], direction: [1, 0] });
    spectator.forget();

    say({ type: "slide", x: 1, y: 0, arrival: { x: 0.5, y: 40 } });
    assert.strictEqual(player.region, to);
    assert.deepStrictEqual(spectator.order(), [
      "leavingLevel",
      "entityAdded",
      "entityUpdated",
      "level",
    ]);
    assert.strictEqual(spectator.ofType("entityAdded")[0]!.entity.eid, wolf);
    assert.deepStrictEqual(lastSeen(spectator), {
      x: 0.5,
      y: 40,
      velocity: [1, 0],
      direction: [1, 0],
    });
    assert.strictEqual(spectator.ofType("level")[0]!.level.x, 1);

    spectator.forget();
    const sound = { type: "sound", origin: null, x: 1, y: 1 } as const;
    from.broadcast({ ...sound, sound: "bleat" });
    to.broadcast({ ...sound, sound: "wolf_howl" });
    assert.deepStrictEqual(
      spectator.ofType("sound").map(({ sound }) => sound),
      ["wolf_howl"],
    );
  });

  it("hears once that the player is elsewhere in the same region", () => {
    const region = emptyRegion();
    region.spawn("sheep", 40, 40);
    const alice = join();
    const bob = join();
    const spectator = spectate(alice.player.eid);
    spectator.forget();
    bob.forget();
    alice.chat("/tel 30 31");
    assert.deepStrictEqual(spectator.order(), [
      "leavingLevel",
      "entityAdded",
      "entityUpdated",
      "level",
    ]);
    assert.strictEqual(spectator.ofType("entityUpdated").length, 1);
    assert.deepStrictEqual(bob.order(), ["entityUpdated"]);
  });

  it("follows the player through a portal", () => {
    const region = emptyRegion();
    const { player, goTo } = join();
    const spectator = spectate(player.eid);
    const [portal] = region.terrain.portals;
    goTo(portal!.x, portal!.y + 1);
    spectator.forget();
    tick(region);
    assert.notStrictEqual(player.region, region);
    assert.strictEqual(spectator.ofType("level").length, 1);
    assert.deepStrictEqual(
      [lastSeen(spectator)!.x, lastSeen(spectator)!.y],
      [player.x, player.y],
    );
  });

  it("hears what the player hears of itself, once and in the same place", () => {
    const region = emptyRegion();
    const alice = join();
    const spectator = spectate(alice.player.eid);
    const heard = ({ ofType }: FakeClient) =>
      ofType("sound").map(({ sound, x, y }) => [sound, x, y]);
    const portals = [...region.terrain.portals];
    const door = portals.find(({ target }) => target.startsWith("house"))!;

    alice.goTo(41, 42);
    alice.player.setHealth(10);
    alice.say({ type: "use", slot: 0 });
    alice.say({ type: "use", slot: 1 });
    alice.say({ type: "cycle", to: "forward" });
    alice.say({ type: "drop" });
    alice.goTo(door.x, door.y + 1.5);
    tick(region);
    const house = alice.player.region;
    assert.notStrictEqual(house, region);
    clearInterval(house.ticker);
    house.clock = () => now;
    const exit = [...house.terrain.portals].find((p) => p.target === "..")!;
    alice.goTo(exit.x, exit.y + 0.5);
    tick(house);
    assert.strictEqual(alice.player.region, region);

    assert.deepStrictEqual(heard(spectator), [
      ["weapon_swing", 41, 42],
      ["eat", 41, 42],
      ["item_drop", 41, 42],
      ["door", door.x, door.y + 1.5],
      ["door", exit.x, exit.y + 0.5],
    ]);
    assert.deepStrictEqual(heard(alice), heard(spectator));
  });

  it("keeps watching when the player dies and wakes up", () => {
    emptyRegion();
    emptyRegion(3, 7);
    const alice = join();
    alice.chat("/tel 24 20 overworld,field:3:7");
    const spectator = spectate(alice.player.eid);
    spectator.forget();
    alice.chat("/hea 0");
    assert.strictEqual(spectator.ofType("youDied").length, 1);
    assert.deepStrictEqual(
      [lastSeen(spectator)!.x, lastSeen(spectator)!.y],
      [50, 50],
    );
    assert.strictEqual(spectator.closed, null);

    spectator.forget();
    alice.goTo(41, 42);
    assert.strictEqual(lastSeen(spectator)!.x, 41);
  });

  it("is shown out when the player leaves", () => {
    emptyRegion();
    const alice = join();
    const spectators = [spectate(alice.player.eid), spectate(alice.player.eid)];
    alice.leave();
    for (const { closed } of spectators) {
      assert.strictEqual(closed?.code, CloseCode.playerLeft);
      assert.ok(closed.reason);
    }
  });

  it("is shown out when there is no such player", () => {
    const region = emptyRegion();
    const sheep = region.spawn("sheep", 40, 40)!;
    const alice = join();
    alice.leave();
    for (const eid of [sheep, alice.player.eid, "nobody", LOCAL_EID, ""]) {
      const { closed, messages } = spectate(eid);
      assert.strictEqual(closed?.code, CloseCode.noSuchPlayer, eid);
      assert.ok(closed.reason);
      assert.deepStrictEqual(messages, []);
    }
  });

  it("cannot say anything, be it well-formed or not", () => {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    const before = alice.player.inspect();
    const { slots } = alice.player.inventory;
    const belongings = [...slots];
    const population = region.entities.size;
    alice.forget();
    bob.forget();

    const attempts: Array<(spectator: FakeClient) => void> = [
      ({ goTo }) => goTo(10, 10),
      ({ say }) =>
        say({ type: "slide", x: 1, y: 0, arrival: { x: 0.5, y: 40 } }),
      ({ chat }) => chat("hello"),
      ({ chat }) => chat("/hea 0"),
      ({ say }) => say({ type: "cycle", to: "forward" }),
      ({ say }) => say({ type: "use", slot: 0 }),
      ({ say }) => say({ type: "drop" }),
      ({ babble }) => babble(),
    ];
    for (const attempt of attempts) {
      const spectator = spectate(alice.player.eid);
      attempt(spectator);
      assert.strictEqual(spectator.closed?.code, CloseCode.notAllowed);

      // It sees no more either, even if its end stays open.
      spectator.forget();
      alice.player.sound("hit_grunt");
      assert.deepStrictEqual(spectator.messages, []);
    }

    assert.strictEqual(alice.player.inspect(), before);
    assert.deepStrictEqual(slots, belongings);
    assert.strictEqual(region.entities.size, population);
    // The sounds are Alice's own.
    assert.deepStrictEqual(
      new Set(alice.messages.map(({ type }) => type)),
      new Set(["sound"]),
    );
    assert.deepStrictEqual(bob.order(), ["sound"]);
  });

  it("comes and goes without anybody noticing", () => {
    const region = emptyRegion();
    const alice = join();
    const bob = join();
    const population = region.entities.size;
    alice.forget();
    bob.forget();

    const first = spectate(alice.player.eid);
    const second = spectate(alice.player.eid);
    assert.strictEqual(region.entities.size, population);
    first.leave();
    first.forget();
    second.forget();
    assert.deepStrictEqual([...alice.messages, ...bob.messages], []);

    alice.goTo(41, 42);
    assert.deepStrictEqual(first.messages, []);
    assert.strictEqual(second.messages.length, 1);
    assert.strictEqual(bob.messages.length, 1);
  });
});
