import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  Connection,
  describeOutage,
  reconnectDelay,
  type TransportHandlers,
} from "../src/client/connection.ts";

/** A connection whose sockets, timers and luck are all in the test's hands. */
function setUp() {
  const sockets: Array<{
    handlers: TransportHandlers;
    open: boolean;
    sent: string[];
  }> = [];
  const timers: Array<{ callback: () => void; ms: number }> = [];
  const log: string[] = [];

  const connection = new Connection({
    open(handlers) {
      const socket = { handlers, open: true, sent: [] as string[] };
      sockets.push(socket);
      return {
        isOpen: () => socket.open,
        send: (data) => void socket.sent.push(data),
      };
    },
    schedule: (callback, ms) => void timers.push({ callback, ms }),
    random: () => 1,
    onConnected: () => void log.push("connected"),
    onMessage: (data) => void log.push(`message ${data}`),
    onDisconnected: () => void log.push("disconnected"),
    onWaiting: () => void log.push("waiting"),
    onEnded: (reason) => void log.push(`ended ${reason}`),
  });
  connection.open();

  return {
    connection,
    sockets,
    timers,
    log,
    socket: () => sockets.at(-1)!,
    /** Closes the current socket. */
    drop(code: number, reason = "") {
      const socket = sockets.at(-1)!;
      socket.open = false;
      socket.handlers.close(code, reason);
    },
    /** Lets the wait for the next try pass. */
    retry: () => timers.at(-1)!.callback(),
  };
}

describe("reconnectDelay", () => {
  it("doubles up to a limit", () => {
    const delays = [0, 1, 2, 3, 4, 5, 50, 5000].map((n) =>
      reconnectDelay(n, 1),
    );
    assert.deepEqual(
      delays,
      [1000, 2000, 4000, 8000, 15000, 15000, 15000, 15000],
    );
  });

  it("leaves up to half of the wait to chance", () => {
    assert.equal(reconnectDelay(1, 0), 1000);
    assert.equal(reconnectDelay(1, 0.5), 1500);
  });
});

describe("describeOutage", () => {
  it("tells a restart, a full server and a lost connection apart", () => {
    const texts = [1001, 1013, 1006].map((code) => describeOutage(code, null));
    assert.match(texts[0]!, /restarting/);
    assert.match(texts[1]!, /full/);
    assert.match(texts[2]!, /Cannot reach/);
  });

  it("keeps the explanation while tries go unanswered", () => {
    const restarting = describeOutage(1001, null);
    assert.equal(describeOutage(1006, restarting), restarting);
    assert.match(describeOutage(1013, restarting), /full/);
  });
});

describe("Connection", () => {
  it("is connected from the server's first message", () => {
    const { connection, log, socket } = setUp();
    assert.equal(connection.isConnected(), false);
    socket().handlers.message("hello");
    socket().handlers.message("inventory");
    assert.equal(connection.isConnected(), true);
    assert.deepEqual(log, ["connected", "message hello", "message inventory"]);
  });

  it("sends only while connected", () => {
    const { connection, drop, retry, socket, sockets } = setUp();
    assert.equal(connection.send("early"), false);
    socket().handlers.message("hello");
    assert.equal(connection.send("one"), true);

    // Closing, but the close has not been reported yet.
    socket().open = false;
    assert.equal(connection.send("closing"), false);

    drop(1001);
    assert.equal(connection.send("gone"), false);
    retry();
    assert.equal(connection.send("not greeted"), false);
    socket().handlers.message("hello");
    assert.equal(connection.send("two"), true);

    assert.deepEqual(
      sockets.map(({ sent }) => sent),
      [["one"], ["two"]],
    );
  });

  it("reports the loss of a connection once, however many tries fail", () => {
    const { drop, log, retry, socket } = setUp();
    socket().handlers.message("hello");
    log.length = 0;
    drop(1001);
    retry();
    drop(1006);
    retry();
    drop(1006);
    assert.deepEqual(log, ["disconnected", "waiting", "waiting", "waiting"]);
  });

  it("does not come back when told that there is no point", () => {
    const { drop, log, socket, timers } = setUp();
    socket().handlers.message("hello");
    log.length = 0;
    drop(4001, "They left.");
    assert.deepEqual(log, ["disconnected", "ended They left."]);
    assert.equal(timers.length, 0);
  });

  it("opens one socket per wait", () => {
    const { drop, retry, sockets, timers } = setUp();
    drop(1006);
    assert.equal(sockets.length, 1);
    assert.equal(timers.length, 1);
    retry();
    assert.equal(sockets.length, 2);
    assert.equal(timers.length, 1);
  });

  it("starts the backoff over only once the server has answered", () => {
    const { drop, retry, socket, timers } = setUp();
    // A full server opens the socket and closes it without a word.
    drop(1013);
    retry();
    drop(1013);
    retry();
    socket().handlers.message("hello");
    drop(1006);
    assert.deepEqual(
      timers.map(({ ms }) => ms),
      [1000, 2000, 1000],
    );
  });
});
