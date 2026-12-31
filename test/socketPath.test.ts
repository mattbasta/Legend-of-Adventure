import assert from "node:assert/strict";
import { it } from "node:test";

import { socketPath } from "../src/client/socketPath.ts";

it("connects each page to its own socket", () => {
  assert.equal(socketPath("/"), "/socket");
  assert.equal(socketPath("/spectate/e12"), "/socket/spectate/e12");
});
