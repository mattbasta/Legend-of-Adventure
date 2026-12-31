import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import * as assert from "assert";

import type { WebSocket } from "ws";

import { SocketConnection } from "../src/server/socketConnection.ts";
import type { ClientMessage } from "../src/shared/messages.ts";

function open() {
  const socket = new EventEmitter();
  const frames: string[] = [];
  Object.assign(socket, {
    send: (frame: string) => frames.push(frame),
    close: (code: number, reason: string) => frames.push(`${code} ${reason}`),
    terminate: () => frames.push("terminated"),
    bufferedAmount: 0,
  });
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
    socket: socket as unknown as { bufferedAmount: number },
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
      "",
      "drop",
      '{"type":"drop"',
      "null",
      "[]",
      "{}",
      '{"type":"attack"}',
      '{"type":"move","x":40,"y":40,"velocity":[5,0],"direction":[1,0]}',
      '{"type":"move","x":null,"y":40,"velocity":[1,0],"direction":[1,0]}',
      '{"type":"slide","x":"nowhere"}',
      '{"type":"chat"}',
      '{"type":"cycle","to":"sideways"}',
      '{"type":"use","slot":-1}',
    ];
    for (const frame of bad) {
      arrive(frame);
    }
    assert.strictEqual(rejected(), bad.length);
    assert.deepStrictEqual(received, []);

    const chat = { type: "chat", text: "line one\nline two" };
    arrive(JSON.stringify(chat));
    assert.deepStrictEqual(received, [chat]);
  });

  it("says in one frame what is said in one go", async () => {
    const { connection, frames } = open();
    const health = (health: number) =>
      connection.send({ type: "health", health });
    health(40);
    health(30);
    assert.deepStrictEqual(frames, []);
    await Promise.resolve();
    health(20);
    await Promise.resolve();
    assert.deepStrictEqual(frames, [
      '[{"type":"health","health":40},{"type":"health","health":30}]',
      '[{"type":"health","health":20}]',
    ]);
  });

  it("says how things were at the time", async () => {
    const { connection, frames } = open();
    const slots = [{ code: "f5", count: 2 }, null];
    connection.send({ type: "inventory", slots });
    slots[0] = null;
    await Promise.resolve();
    assert.deepStrictEqual(JSON.parse(frames[0]!), [
      { type: "inventory", slots: [{ code: "f5", count: 2 }, null] },
    ]);
  });

  it("gets across what was said before it closes", async () => {
    const { connection, frames } = open();
    connection.send({ type: "youDied" });
    connection.close(4001, "gone");
    await Promise.resolve();
    assert.deepStrictEqual(frames, ['[{"type":"youDied"}]', "4001 gone"]);
  });

  it("gives up on a client that has stopped reading", async () => {
    const { connection, frames, socket } = open();
    socket.bufferedAmount = 200_000;
    connection.send({ type: "youDied" });
    await Promise.resolve();
    socket.bufferedAmount = 2_000_000;
    connection.send({ type: "youDied" });
    await Promise.resolve();
    assert.deepStrictEqual(frames, ['[{"type":"youDied"}]', "terminated"]);
  });

  it("has no use for binary frames", () => {
    const { arrive, received, rejected } = open();
    arrive('{"type":"drop"}', true);
    assert.deepStrictEqual([received, rejected()], [[], 0]);
  });
});
