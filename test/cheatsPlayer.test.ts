import { once } from "node:events";
import { afterEach, beforeEach, describe, it } from "node:test";
import * as assert from "assert";

import { WebSocket } from "ws";

import { getRegion } from "../src/regions.ts";
import { type ServerHandle, startServer } from "../src/server/index.ts";
import { EntityType } from "../src/types.ts";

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
    const frames: Array<string> = [];
    ws.on("message", (data) => frames.push(data.toString()));
    await once(ws, "open");

    /** Resolves once a frame starting with `prefix` has arrived. */
    const waitFor = async (prefix: string) => {
      const deadline = Date.now() + 2_000;
      while (Date.now() < deadline) {
        const found = frames.find((frame) => frame.startsWith(prefix));
        if (found !== undefined) {
          return found;
        }
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      throw new Error(`no ${prefix} frame in ${JSON.stringify(frames)}`);
    };
    /** Sends a command and returns the frames up to a marker reply. */
    const cheat = async (message: string) => {
      frames.length = 0;
      ws.send(`cha\n${message}`);
      ws.send("cha\n/marker");
      const deadline = Date.now() + 2_000;
      while (!frames.some((frame) => frame.endsWith("\nUnknown command"))) {
        assert.ok(Date.now() < deadline, `no answer to ${message}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return frames.filter((frame) => !frame.endsWith("\nUnknown command"));
    };

    await waitFor("lev");
    const send = (frame: string) => ws.send(frame);
    return { frames, cheat, send, waitFor };
  }

  const spawnRegion = () => getRegion("overworld", "field", 0, 0)!;
  const onlyPlayer = () =>
    [...spawnRegion().entities].find(({ type }) => type === EntityType.player)!;

  it("answers where the player is, not at the origin", async () => {
    const { cheat } = await join();
    assert.deepStrictEqual(
      (await cheat("/get #health")).filter((f) => f.startsWith("cha")),
      ["chaevt:\n50 50\n100"],
    );
  });

  it("does not broadcast commands to other players", async () => {
    const alice = await join();
    const bob = await join();
    bob.frames.length = 0;
    await alice.cheat("/hea nonsense");
    await alice.cheat("/get #health");
    await alice.cheat("/nam Alice");
    await bob.waitFor("epu");
    assert.ok(!bob.frames.some((frame) => frame.startsWith("cha")));
    assert.match(
      bob.frames.find((frame) => frame.startsWith("epu"))!,
      /^epuevt:e\d+\n{"nametag":"Alice"}\n50 50$/,
    );
  });

  it("/hea and /god change what kills the player", async () => {
    const { cheat } = await join();
    assert.ok((await cheat("/hea 40")).includes("hea40"));

    await cheat("/god on");
    const immortal = await cheat("/hea 0");
    assert.ok(immortal.includes("hea0"));
    assert.ok(!immortal.includes("dea"));

    await cheat("/god off");
    const mortal = await cheat("/hea 0");
    assert.ok(mortal.includes("dea"));
    assert.ok(mortal.includes("hea100"));
    // Dying in the spawn region stays there; the client still needs a level.
    assert.ok(mortal.some((frame) => frame.startsWith("lev")));
  });

  it("/god off revives a player whose health ran out", async () => {
    const { cheat } = await join();
    await cheat("/god on");
    await cheat("/hea 0");
    const frames = await cheat("/god off");
    assert.ok(frames.includes("hea10"));
    assert.ok(!frames.includes("dea"));

    // Only then: health that is left over stays as it was.
    await cheat("/hea 40");
    await cheat("/god on");
    const unhurt = await cheat("/god off");
    assert.ok(!unhurt.some((frame) => frame.startsWith("hea")));
  });

  it("/giv updates the inventory", async () => {
    const { cheat } = await join();
    const frames = await cheat("/giv p3");
    assert.ok(frames.some((f) => f.startsWith("inv") && f.includes("2:p3:1")));
    assert.ok(frames.some((f) => f.endsWith("\nItem is in slot 2")));
  });

  it("/giv leaves the inventory alone when the code is bad", async () => {
    const { cheat } = await join();
    const contents = () => {
      const { slots, counts } = onlyPlayer().inventory!;
      return { slots: [...slots], counts: [...counts] };
    };
    const before = contents();
    for (const code of ["x1", "f5x", "wsw.plain", "wsw.shiny.3"]) {
      const frames = await cheat(`/giv ${code}`);
      assert.ok(
        frames.some((frame) => frame.includes("\nInvalid item code.")),
        code,
      );
      assert.ok(!frames.some((frame) => frame.startsWith("inv")), code);
      assert.deepStrictEqual(contents(), before, code);
    }
  });

  it("/tel within a region resends the level and its entities", async () => {
    const { cheat } = await join();
    const frames = await cheat("/tel 30 31");
    const order = frames.map((frame) => frame.slice(0, 3));
    const adds = order.filter((kind) => kind === "add").length;

    assert.strictEqual(adds, spawnRegion().entities.size - 1);
    assert.ok(order.indexOf("flv") < order.indexOf("add"));
    assert.ok(order.lastIndexOf("add") < order.indexOf("lev"));
    assert.ok(frames.includes('epuevt:local\n{"x":30,"y":31}'));
    assert.deepStrictEqual([onlyPlayer().x, onlyPlayer().y], [30, 31]);
  });

  it("/tel moves to another region, and refuses impossible ones", async () => {
    const { cheat } = await join();
    for (const [args, reply] of [
      ["5 5 overworld,house:0:0", "No such region"],
      ["500 5", "Those coordinates are outside the region"],
      ["60 5 overworld,field:0:0,house:1:1", "Those coordinates are outside"],
    ] as const) {
      const frames = await cheat(`/tel ${args}`);
      assert.ok(
        frames.some((frame) => frame.includes(reply)),
        args,
      );
      assert.ok(!frames.includes("flv"), args);
    }

    const moved = await cheat("/tel 20 21 overworld,field:3:-2");
    const level = moved.find((frame) => frame.startsWith("lev"))!;
    const { x, y } = JSON.parse(level.slice(3));
    assert.deepStrictEqual([x, y], [3, -2]);
    const there = getRegion("overworld", "field", 3, -2)!;
    assert.ok([...there.entities].some(({ type }) => type === "player"));
  });

  it("survives leaving a building that was teleported into", async () => {
    const { cheat } = await join();
    const house = "overworld,field:0:0,house:1:1";
    const [exit] = getRegion("overworld,field:0:0", "house", 1, 1)!.terrain
      .portals;

    // Every exit pops one saved position, and the player starts with one.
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
    const frames = await cheat("/spn sheep");
    assert.strictEqual(sheep(), before + 1);
    assert.ok(
      frames.some((f) => f.startsWith("add") && f.includes('"type":"sheep"')),
    );
    assert.ok(frames.some((frame) => frame.endsWith("\nSpawned sheep")));
  });

  it("announces a killed NPC as a death, then as a departure", async () => {
    const { frames, cheat, send, waitFor } = await join();
    await cheat("/spn sheep");
    const sheep = [...spawnRegion().entities].at(-1)!;
    assert.strictEqual(sheep.type, EntityType.sheep);

    // Within reach of the sword in slot 0, which takes two swings.
    [sheep.x, sheep.y] = [onlyPlayer().x, onlyPlayer().y];
    send("use\n0");
    send("use\n0");

    await waitFor(`delevt:${sheep.eid}\n`);
    assert.deepStrictEqual(
      frames.filter((frame) => /^de[dl]/.test(frame)),
      [`dedevt:${sheep.eid}\n`, `delevt:${sheep.eid}\n${sheep.eid}`],
    );
  });

  it("/efx and /efc reach the player's client", async () => {
    const { cheat } = await join();
    assert.ok((await cheat("/efx flip")).includes("efxevt:\nflip"));
    assert.ok((await cheat("/efc")).includes("efcevt:\n"));
  });
});
