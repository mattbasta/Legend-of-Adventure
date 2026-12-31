import { describe, it } from "node:test";
import * as assert from "assert";

import { getRegionData } from "../src/regions.ts";

describe("region IDs", () => {
  it("parses a top-level region ID", () => {
    assert.deepStrictEqual(getRegionData("overworld,field:3:4"), [
      "overworld",
      "field",
      3,
      4,
      null,
    ]);
  });

  it("parses a nested region ID", () => {
    assert.deepStrictEqual(getRegionData("overworld,field:1:0,dungeon:2:3"), [
      "overworld,field:1:0",
      "dungeon",
      2,
      3,
      null,
    ]);
  });

  it("falls back to the default region for malformed IDs", () => {
    assert.deepStrictEqual(getRegionData("garbage"), [
      "overworld",
      "field",
      0,
      0,
      null,
    ]);
  });
});
