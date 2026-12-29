import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import * as assert from "assert";

import type { WebSocket } from "ws";

import { SocketConnection } from "../src/server/socketConnection.ts";
import type { ClientMessage } from "../src/shared/messages.ts";

function open() {
  const socket = new EventEmitter();
  const frames: string[] = [];
  Object.assign(socket, { send: (frame: string) => frames.push(frame) });
  const connection = new SocketConnection(socket as unknown as WebSocket);

  const received: ClientMessage[] = [];
  let rejected = 0;
  connection.listen({
    message: (message) => received.push(message),
    rejected: () => (rejected += 1),
    close() {},
  });
  return {
    connection,
    frames,
    received,
    rejected: () => rejected,
    arrive: (frame: string, isBinary = false) =>
      socket.emit("message", Buffer.from(frame), isBinary),
  };
}

describe("a player's socket", () => {
  it("rejects malformed and unknown frames, and carries on", () => {
    const { arrive, received, rejected } = open();
    const bad = [
      "loc\nhere:there:0:0:0:1",
      "loc\n40:40:5:0:1:0",
      "loc\n1:2:0:0",
      "use\n-1",
      "use\nabc",
      "cyc\nsideways",
      "lev\nnowhere",
      "xyz\n",
      "",
    ];
    for (const frame of bad) {
      arrive(frame);
    }
    assert.strictEqual(rejected(), bad.length);
    assert.deepStrictEqual(received, []);

    arrive("cha\nline one\nline two");
    assert.deepStrictEqual(received, [
      { type: "chat", text: "line one\nline two" },
    ]);
  });

  it("has no use for binary frames", () => {
    const { arrive, received, rejected } = open();
    arrive("dro\n0", true);
    assert.deepStrictEqual([received, rejected()], [[], 0]);
  });
});
