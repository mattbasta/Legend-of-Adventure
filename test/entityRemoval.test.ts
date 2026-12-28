import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { removeEntity } from "../src/client/entityRemoval.ts";

const makeRegistry = (): Record<string, { name: string }> => ({
  local: { name: "me" },
  e1: { name: "sheep" },
  e2: { name: "wolf" },
});

describe("client entity removal", () => {
  it("removes an entity and hands it back", () => {
    const registry = makeRegistry();
    const result = removeEntity(registry, "e1", "local");
    assert.deepEqual(result, { removed: { name: "sheep" }, follow: "local" });
    assert.deepEqual(Object.keys(registry), ["local", "e2"]);
  });

  it("does nothing for an entity that is already gone", () => {
    const registry = makeRegistry();
    removeEntity(registry, "e1", "local");
    const result = removeEntity(registry, "e1", "local");
    assert.deepEqual(result, { removed: null, follow: "local" });
    assert.deepEqual(Object.keys(registry), ["local", "e2"]);
  });

  it("does not mistake inherited properties for entities", () => {
    const result = removeEntity(makeRegistry(), "constructor", "local");
    assert.equal(result.removed, null);
  });

  it("ignores and logs a deletion of the local player", (t) => {
    const warn = t.mock.method(console, "warn", () => {});
    const registry = makeRegistry();
    const result = removeEntity(registry, "local", "local");
    assert.deepEqual(result, { removed: null, follow: "local" });
    assert.ok(registry["local"]);
    assert.equal(warn.mock.callCount(), 1);
  });

  it("returns the camera to the local player when its target goes", () => {
    const registry = makeRegistry();
    assert.equal(removeEntity(registry, "e1", "e1").follow, "local");
  });

  it("leaves the camera alone when some other entity goes", () => {
    const registry = makeRegistry();
    assert.equal(removeEntity(registry, "e1", "e2").follow, "e2");
  });
});
