import { once } from "node:events";
import { afterEach, beforeEach, describe, it } from "node:test";
import * as assert from "assert";

import { WebSocket } from "ws";

import { getRegion } from "../src/regions.ts";
import { type ServerHandle, startServer } from "../src/server/index.ts";
import type {
  ClientMessage,
  OfType,
  ServerMessage,
} from "../src/shared/messages.ts";
import { Player } from "../src/entities/player.ts";
import type { Sheep } from "../src/entities/species/sheep.ts";

/** Commands typed over a real socket, against the real player class. */
describe("slash commands in a running server", () => {
  let handle: ServerHandle;

  beforeEach(async () => {
    handle = await startServer({ port: 0, bundleClient: false });
  });
  afterEach(async () => {
    await handle.shutdown("test");
  });

  async function join() {
    const ws = new WebSocket(`ws://localhost:${handle.port}/socket`);
    const messages: ServerMessage[] = [];
    ws.on("message", (data) => messages.push(...JSON.parse(data.toString())));
    await once(ws, "open");

    const send = (message: ClientMessage) => ws.send(JSON.stringify(message));
    const until = async (done: () => boolean, complaint: string) => {
      const deadline = Date.now() + 2_000;
      while (!done()) {
        assert.ok(Date.now() < deadline, complaint);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    };

    /** Resolves once a message of this type is in, from `origin` if given. */
    const waitFor = (type: ServerMessage["type"], origin?: string) =>
      until(
        () =>
          messages.some(
            (message) =>
              message.type === type &&
              (!origin || ("origin" in message && message.origin === origin)),
          ),
        `no ${type} in ${JSON.stringify(messages)}`,
      );
    /** Sends a command and returns the messages up to a marker reply. */
    const cheat = async (text: string) => {
      const isMarker = (message: ServerMessage) =>
        message.type === "chat" && message.text === "Unknown command";
      messages.length = 0;
      send({ type: "chat", text });
      send({ type: "chat", text: "/marker" });
      await until(() => messages.some(isMarker), `no answer to ${text}`);
      return messages.filter((message) => !isMarker(message));
    };

    await waitFor("level");
    return { messages, cheat, send, waitFor };
  }

  const ofType = <T extends ServerMessage["type"]>(
    messages: ServerMessage[],
    type: T,
  ) =>
    messages.filter(
      (message): message is OfType<ServerMessage, T> => message.type === type,
    );
  const has = (messages: ServerMessage[], type: ServerMessage["type"]) =>
    ofType(messages, type).length > 0;
  /** What the server said in reply, as opposed to the villagers' chatter. */
  const replies = (messages: ServerMessage[]) =>
    ofType(messages, "chat").filter(({ origin }) => origin === null);
  const texts = (messages: ServerMessage[]) =>
    replies(messages).map(({ text }) => text);
  const healths = (messages: ServerMessage[]) =>
    ofType(messages, "health").map(({ health }) => health);

  const spawnRegion = () => getRegion("overworld", "field", 0, 0)!;
  const onlyPlayer = () =>
    [...spawnRegion().entities].find((entity) => entity instanceof Player)!;

  it("answers where the player is, not at the origin", async () => {
    const { cheat } = await join();
    assert.deepStrictEqual(replies(await cheat("/get #health")), [
      { type: "chat", origin: null, x: 50, y: 50, text: "100" },
    ]);
  });

  it("does not broadcast commands to other players", async () => {
    const alice = await join();
    const bob = await join();
    bob.messages.length = 0;
    await alice.cheat("/hea nonsense");
    await alice.cheat("/get #health");
    await alice.cheat("/nam Alice");
    // The town goes about its business meanwhile, so look for Alice's only.
    const [{ eid }] = [...spawnRegion().entities].filter(
      (entity) => entity instanceof Player,
    ) as [Player];
    await bob.waitFor("entityUpdated", eid);
    assert.deepStrictEqual(
      bob.messages.filter(
        (message) => "origin" in message && message.origin === eid,
      ),
      [{ type: "entityUpdated", origin: eid, changes: { nametag: "Alice" } }],
    );
  });

  it("/hea and /god change what kills the player", async () => {
    const { cheat } = await join();
    assert.deepStrictEqual(healths(await cheat("/hea 40")), [40]);

    await cheat("/god on");
    const immortal = await cheat("/hea 0");
    assert.deepStrictEqual(healths(immortal), [0]);
    assert.ok(!has(immortal, "youDied"));

    await cheat("/god off");
    const mortal = await cheat("/hea 0");
    assert.ok(has(mortal, "youDied"));
    assert.ok(healths(mortal).includes(100));
    // Dying in the spawn region stays there; the client still needs a level.
    assert.ok(has(mortal, "level"));
  });

  it("/god off revives a player whose health ran out", async () => {
    const { cheat } = await join();
    await cheat("/god on");
    await cheat("/hea 0");
    const revived = await cheat("/god off");
    assert.deepStrictEqual(healths(revived), [10]);
    assert.ok(!has(revived, "youDied"));

    // Only then: health that is left over stays as it was.
    await cheat("/hea 40");
    await cheat("/god on");
    const unhurt = await cheat("/god off");
    assert.deepStrictEqual(healths(unhurt), []);
  });

  it("/giv updates the inventory", async () => {
    const { cheat } = await join();
    const messages = await cheat("/giv p3");
    assert.deepStrictEqual(ofType(messages, "inventory").at(-1)!.slots[2], {
      code: "p3",
      count: 1,
    });
    assert.deepStrictEqual(texts(messages), ["Item is in slot 2"]);
  });

  it("/giv leaves the inventory alone when the code is bad", async () => {
    const { cheat } = await join();
    const contents = () => {
      const { slots, counts } = onlyPlayer().inventory;
      return { slots: [...slots], counts: [...counts] };
    };
    const before = contents();
    for (const code of ["x1", "f5x", "wsw.plain", "wsw.shiny.3"]) {
      const messages = await cheat(`/giv ${code}`);
      assert.match(texts(messages).join(), /^Invalid item code\./, code);
      assert.ok(!has(messages, "inventory"), code);
      assert.deepStrictEqual(contents(), before, code);
    }
  });

  it("/tel within a region resends the level and its entities", async () => {
    const { cheat } = await join();
    const messages = await cheat("/tel 30 31");
    const order = messages.map(({ type }) => type);

    assert.strictEqual(
      ofType(messages, "entityAdded").length,
      spawnRegion().entities.size - 1,
    );
    assert.ok(order.indexOf("leavingLevel") < order.indexOf("entityAdded"));
    assert.ok(order.lastIndexOf("entityAdded") < order.indexOf("level"));
    assert.deepStrictEqual(
      ofType(messages, "entityUpdated").find(({ origin }) => origin === "local")
        ?.changes,
      { x: 30, y: 31 },
    );
    assert.deepStrictEqual([onlyPlayer().x, onlyPlayer().y], [30, 31]);
  });

  it("/tel moves to another region, and refuses impossible ones", async () => {
    const { cheat } = await join();
    for (const [args, reply] of [
      ["5 5 overworld,house:0:0", "No such region"],
      ["500 5", "Those coordinates are outside the region"],
      ["60 5 overworld,field:0:0,house:1:1", "Those coordinates are outside"],
    ] as const) {
      const messages = await cheat(`/tel ${args}`);
      assert.ok(texts(messages).join().includes(reply), args);
      assert.ok(!has(messages, "leavingLevel"), args);
    }

    const moved = await cheat("/tel 20 21 overworld,field:3:-2");
    const { x, y } = ofType(moved, "level")[0]!.level;
    assert.deepStrictEqual([x, y], [3, -2]);
    const there = getRegion("overworld", "field", 3, -2)!;
    assert.ok([...there.entities].some(({ type }) => type === "player"));
  });

  it("/tel refuses a dungeon room that is not there", async () => {
    const { cheat } = await join();
    // Left of, above, right of and below any grid there could be.
    for (const room of ["-9:0", "0:-9", "9:0", "0:9"]) {
      const region = `overworld,field:1:0,dungeon:${room}`;
      const messages = await cheat(`/tel 14 14 ${region}`);
      assert.deepStrictEqual(texts(messages), ["No such region"], room);
      assert.ok(!has(messages, "leavingLevel"), room);
    }
    assert.ok(onlyPlayer());
  });

  it("survives leaving a building that was teleported into", async () => {
    const { cheat } = await join();
    const house = "overworld,field:0:0,house:1:1";
    const [exit] = getRegion("overworld,field:0:0", "house", 1, 1)!.terrain
      .portals;

    // Every exit wants a saved position, and teleporting in left none.
    for (let i = 0; i < 2; i++) {
      await cheat(`/tel ${exit!.x} ${exit!.y} ${house}`);
      const deadline = Date.now() + 2_000;
      while (!onlyPlayer()) {
        assert.ok(Date.now() < deadline, "never left the house");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
  });

  it("/spn puts a live entity in the region", async () => {
    const { cheat } = await join();
    const sheep = () =>
      [...spawnRegion().entities].filter(({ type }) => type === "sheep").length;
    const before = sheep();
    const messages = await cheat("/spn sheep");
    assert.strictEqual(sheep(), before + 1);
    assert.ok(
      ofType(messages, "entityAdded").some(
        ({ entity }) => entity.type === "sheep",
      ),
    );
    assert.deepStrictEqual(texts(messages), ["Spawned sheep"]);
  });

  it("announces a killed NPC as a death, then as a departure", async () => {
    const { messages, cheat, send, waitFor } = await join();
    await cheat("/spn sheep");
    const sheep = [...spawnRegion().entities].at(-1)!;
    assert.strictEqual(sheep.type, "sheep");

    // Within reach of the sword in slot 0, and one swing from death.
    [sheep.x, sheep.y] = [onlyPlayer().x, onlyPlayer().y];
    (sheep as Sheep).vitals.set(1);
    send({ type: "use", slot: 0 });

    await waitFor("entityRemoved", sheep.eid);
    assert.deepStrictEqual(
      messages.filter(
        ({ type }) => type === "entityDied" || type === "entityRemoved",
      ),
      [
        { type: "entityDied", origin: sheep.eid },
        { type: "entityRemoved", origin: sheep.eid },
      ],
    );
  });

  it("/efx and /efc reach the player's client", async () => {
    const { cheat } = await join();
    for (const [command, effect] of [
      ["/efx flip", "flip"],
      ["/efc", null],
    ] as const) {
      assert.deepStrictEqual(ofType(await cheat(command), "effect"), [
        { type: "effect", effect },
      ]);
    }
  });
});
