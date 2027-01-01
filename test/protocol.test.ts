import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import * as assert from "assert";

import { z } from "zod";

import { clientMessage, serverMessage } from "../src/shared/messages.ts";
import { PROTOCOL_VERSION } from "../src/shared/protocolVersion.ts";
import type { ClientMessage } from "../src/shared/messages.ts";
import { disposeAllRegions } from "../src/regions.ts";
import { Player } from "../src/entities/player.ts";
import { FakeClient } from "./support/fakeClient.ts";

const accepts = (message: unknown) => clientMessage.safeParse(message).success;

const MOVE = {
  type: "move",
  x: 1.5,
  y: 2,
  velocity: [0, -1],
  direction: [1, 0],
} as const;

/** For each message a client can send: good ones, and ways to get it wrong. */
const CLIENT_MESSAGES: {
  [T in ClientMessage["type"]]: { good: unknown[]; bad: unknown[] };
} = {
  move: {
    good: [MOVE, { ...MOVE, velocity: [0, 0] }],
    bad: [
      { type: "move" },
      { ...MOVE, x: "1.5" },
      { ...MOVE, x: null },
      { ...MOVE, y: Infinity },
      { ...MOVE, y: NaN },
      { ...MOVE, velocity: [5, 0] },
      { ...MOVE, velocity: [0.5, 0] },
      { ...MOVE, velocity: [0] },
      { ...MOVE, velocity: [0, 0, 0] },
      { ...MOVE, direction: [0, 9] },
      { ...MOVE, direction: undefined },
    ],
  },
  slide: {
    good: [{ type: "slide", x: 3, y: -4, arrival: { x: 0.5, y: 50 } }],
    bad: [
      { type: "slide" },
      { type: "slide", x: 3 },
      { type: "slide", x: 3, y: -4 },
      { type: "slide", x: "3", y: "4", arrival: { x: 0.5, y: 50 } },
    ],
  },
  chat: {
    good: [
      { type: "chat", text: "hello there\nworld" },
      { type: "chat", text: "/giv p3" },
    ],
    bad: [
      { type: "chat" },
      { type: "chat", text: 5 },
      { type: "chat", text: ["hi"] },
    ],
  },
  cycle: {
    good: [
      { type: "cycle", to: "forward" },
      { type: "cycle", to: "back" },
    ],
    bad: [{ type: "cycle" }, { type: "cycle", to: "sideways" }],
  },
  use: {
    good: [{ type: "use", slot: 0 }],
    bad: [
      { type: "use" },
      { type: "use", slot: -1 },
      { type: "use", slot: 1.5 },
      { type: "use", slot: "0" },
    ],
  },
  drop: {
    good: [{ type: "drop" }],
    bad: [{ type: "Drop" }],
  },
};

/** The version, and what the messages looked like when it became that. */
const RECORDED = { version: 5, digest: "0ca1cf5b43c20a70" };

describe("the protocol version", () => {
  it("goes up when the messages change", () => {
    const schemas = [serverMessage, clientMessage].map((schema) =>
      z.toJSONSchema(schema),
    );
    const digest = createHash("sha256")
      .update(JSON.stringify(schemas))
      .digest("hex")
      .slice(0, 16);
    assert.deepStrictEqual(
      { version: PROTOCOL_VERSION, digest },
      RECORDED,
      "The messages are not what they were. Raise PROTOCOL_VERSION, so that " +
        "open pages reload, and record it here along with the new digest " +
        `(${digest}). If only Zod changed, the digest will do.`,
    );
  });
});

describe("messages from a client", () => {
  for (const [type, { good, bad }] of Object.entries(CLIENT_MESSAGES)) {
    it(`takes a good ${type}, and no bad one`, () => {
      for (const message of good) {
        assert.ok(accepts(message), JSON.stringify(message));
      }
      for (const message of bad) {
        assert.ok(!accepts(message), JSON.stringify(message));
      }
    });
  }

  it("turns down whatever is no message at all", () => {
    for (const junk of [null, 5, "drop", [], {}, { type: "attack" }]) {
      assert.ok(!accepts(junk), JSON.stringify(junk));
    }
  });
});

describe("messages from the server", () => {
  it("fit their schemas, and are the same after a trip over the wire", () => {
    const alice = new FakeClient();
    const bob = new FakeClient();
    try {
      const player = new Player(alice);
      new Player(bob);
      // Between them these set off one of each.
      bob.chat("hello");
      for (const command of [
        "/efx flip",
        "/efc",
        "/epu speed 1",
        "/nam Bob",
        "/god on",
        "/spn sheep",
        "/tel 40 40",
      ]) {
        bob.chat(command);
      }
      bob.goTo(41, 41);
      player.showParticles({ macro: "godmode", count: 3, x: 0, y: 0 });
      player.sound("bleat");
      player.emit({ type: "entityDied" });
      player.die();
      alice.leave();
    } finally {
      disposeAllRegions();
    }

    const sent = [...alice.messages, ...bob.messages];
    for (const message of sent) {
      assert.deepStrictEqual(
        serverMessage.parse(JSON.parse(JSON.stringify(message))),
        message,
      );
    }
    assert.deepStrictEqual([...new Set(sent.map(({ type }) => type))].sort(), [
      "chat",
      "effect",
      "entityAdded",
      "entityDied",
      "entityOverridden",
      "entityRemoved",
      "entityUpdated",
      "health",
      "hello",
      "inventory",
      "leavingLevel",
      "level",
      "particles",
      "sound",
      "youDied",
    ]);
  });
});
