import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FrameLoop } from "../src/client/frameLoop.ts";

/** A loop whose frames come when told to, and a log of what it did. */
function setup(onUpdate?: (loop: FrameLoop) => void) {
  const log: Array<string> = [];
  const pending = new Map<number, (now: number) => void>();
  let lastId = 0;

  const loop = new FrameLoop({
    requestFrame(callback) {
      pending.set(++lastId, callback);
      return lastId;
    },
    cancelFrame: (id) => void pending.delete(id),
    update(now) {
      log.push(`update ${now}`);
      onUpdate?.(loop);
    },
    draw: (now) => void log.push(`draw ${now}`),
  });

  function frame(now: number) {
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(now);
  }
  return { loop, log, pending, frame };
}

describe("FrameLoop", () => {
  it("draws what the update of the same frame left", () => {
    const { loop, log, frame } = setup();
    loop.start();
    frame(1);
    frame(2);
    assert.deepEqual(log, ["update 1", "draw 1", "update 2", "draw 2"]);
  });

  it("keeps the order after stopping and starting", () => {
    const { loop, log, frame } = setup();
    loop.start();
    frame(1);
    loop.stop();
    frame(2);
    loop.start();
    frame(3);
    assert.deepEqual(log, ["update 1", "draw 1", "update 3", "draw 3"]);
  });

  it("does not draw when the update stopped the loop", () => {
    const { loop, log, pending, frame } = setup((loop) => loop.stop());
    loop.start();
    frame(1);
    assert.deepEqual(log, ["update 1"]);
    assert.equal(pending.size, 0);
    assert.equal(loop.running, false);
  });

  it("asks for one frame at a time, however often it is started", () => {
    const { loop, pending } = setup();
    loop.start();
    loop.start();
    assert.equal(pending.size, 1);
    loop.stop();
    loop.stop();
    assert.equal(pending.size, 0);
  });
});
