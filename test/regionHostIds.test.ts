import { describe, it } from "node:test";
import * as assert from "assert";

import { Sheep } from "../src/entities/species/sheep.ts";
import { VirtualEntity } from "../src/entity.ts";
import type { Region } from "../src/regions.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

describe("entity ids", () => {
  it("never repeat between the old entity tree and the new one", () => {
    const host = new FakeRegion();
    const eids = Array.from({ length: 5 }, () => [
      new VirtualEntity(EntityType.wolf, host as unknown as Region).eid,
      new Sheep(host).eid,
    ]).flat();
    assert.strictEqual(new Set(eids).size, eids.length);
  });
});
