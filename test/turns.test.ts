import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { Turns } from "../src/client/turns.ts";

describe("who of all that talk can be heard", () => {
  let heard: Set<string>;
  let turns: Turns<string>;
  const talk = (eid: string, distance: number, line = `${eid}'s`) =>
    turns.take(eid, distance, () => {
      heard.add(line);
      return line;
    });
  const now = () => [...heard].sort();

  beforeEach(() => {
    heard = new Set();
    turns = new Turns((line) => heard.delete(line));
  });

  it("is two at once, and the nearest", () => {
    talk("far", 8);
    talk("near", 2);
    talk("farther", 9);
    assert.deepEqual(now(), ["far's", "near's"]);
    talk("close", 5);
    assert.deepEqual(now(), ["close's", "near's"]);
  });

  it("is nobody twice: a new line cuts off the last", () => {
    talk("near", 2, "one");
    talk("far", 8);
    talk("near", 2, "two");
    assert.deepEqual(now(), ["far's", "two"]);
    // The first was only now found to have ended, which is old news.
    turns.done("near", "one");
    talk("farther", 9);
    assert.deepEqual(now(), ["far's", "two"]);
  });

  it("is somebody else once they are done", () => {
    talk("a", 1);
    talk("b", 2);
    turns.done("a", "a's");
    heard.delete("a's");
    talk("c", 9);
    assert.deepEqual(now(), ["b's", "c's"]);
  });

  it("is nobody who was told to be quiet", () => {
    talk("a", 1);
    talk("b", 2);
    turns.silence("a");
    turns.silence("nobody");
    assert.deepEqual(now(), ["b's"]);
    turns.silenceAll();
    assert.deepEqual(now(), []);
  });

  it("takes no turn from anybody for a line that did not start", () => {
    turns.take("a", 1, () => null);
    turns.take("b", 1, () => null);
    talk("c", 9);
    talk("d", 9);
    assert.deepEqual(now(), ["c's", "d's"]);
  });
});
