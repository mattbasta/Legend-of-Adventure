import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { judge } from "../src/client/outdated.ts";
import { PROTOCOL_VERSION } from "../src/shared/protocolVersion.ts";

function makeStorage() {
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  return () => storage;
}

const NEXT = PROTOCOL_VERSION + 1;

describe("a page and the version of the server", () => {
  it("is happy with its own", () => {
    assert.equal(judge(PROTOCOL_VERSION, makeStorage()), "current");
  });

  it("reloads for another, older ones included, but only once", () => {
    for (const version of [NEXT, PROTOCOL_VERSION - 1]) {
      const storage = makeStorage();
      assert.equal(judge(version, storage), "reload");
      assert.equal(judge(version, storage), "stuck");
      assert.equal(judge(version, storage), "stuck");
    }
  });

  it("reloads again for the one after", () => {
    const storage = makeStorage();
    judge(NEXT, storage);
    assert.equal(judge(NEXT + 1, storage), "reload");
  });

  it("starts over once it has been up to date", () => {
    const storage = makeStorage();
    judge(NEXT, storage);
    judge(PROTOCOL_VERSION, storage);
    assert.equal(judge(NEXT, storage), "reload");
  });

  it("does without storage where the browser blocks it", () => {
    const blocked = () => {
      throw new Error("Access is denied for this document.");
    };
    assert.equal(judge(PROTOCOL_VERSION, blocked), "current");
    assert.equal(judge(NEXT, blocked), "stuck");
  });

  it("does not reload if it cannot remember that it did", () => {
    const full = () => ({
      ...makeStorage()(),
      setItem() {
        throw new Error("The quota has been exceeded.");
      },
    });
    assert.equal(judge(NEXT, full), "stuck");
  });
});
