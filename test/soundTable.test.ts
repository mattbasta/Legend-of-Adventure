import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

import { PRIVATE_SOUNDS, SOUND_NAMES } from "../src/client/soundTable.ts";
import { serverMessage } from "../src/shared/messages.ts";
import { WORLD_SOUNDS } from "../src/shared/worldSounds.ts";

const DOC = path.join(import.meta.dirname, "../docs/sounds.md");

describe("the sound table", () => {
  it("has everything the server can announce, and what only we hear", () => {
    const known = new Set<string>(WORLD_SOUNDS);
    assert.deepEqual(
      SOUND_NAMES.filter((name) => !known.has(name)),
      [...PRIVATE_SOUNDS].reverse(),
    );
    assert.equal(SOUND_NAMES.length, WORLD_SOUNDS.length + 2);
  });

  it("goes with what the wire allows, which is no other name", () => {
    const allows = (sound: string) =>
      serverMessage.safeParse({
        type: "sound",
        origin: null,
        sound,
        x: 1,
        y: 1,
      }).success;
    assert.deepEqual(SOUND_NAMES.filter(allows).sort(), [...WORLD_SOUNDS]);
    assert.ok(!allows("burp"));
  });

  it("is documented in full", () => {
    const [wired] = readFileSync(DOC, "utf-8").split("## Proposed");
    const listed = [...wired!.matchAll(/^\| `([a-z_]+)`/gm)].map(([, n]) => n);
    assert.deepEqual(listed.sort(), [...SOUND_NAMES].sort());
  });
});
