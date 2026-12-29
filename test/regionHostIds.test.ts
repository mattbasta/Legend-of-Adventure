import { describe, it } from "node:test";
import * as assert from "assert";

import { Chest } from "../src/entities/props/chest.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

describe("entity ids", () => {
  it("never repeat, whatever the entity and wherever it is", () => {
    const hosts = [new FakeRegion(), new FakeRegion()];
    const eids = Array.from({ length: 5 }, () =>
      hosts.flatMap((host) => [new Chest(host).eid, new Sheep(host).eid]),
    ).flat();
    assert.strictEqual(new Set(eids).size, eids.length);
  });
});
