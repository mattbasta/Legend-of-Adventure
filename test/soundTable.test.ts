import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

import { renderBeeps } from "../src/client/placeholder.ts";
import {
  parseFileName,
  PLACEHOLDERS,
  SOUND_NAMES,
  soundUrls,
} from "../src/client/soundTable.ts";
import { serverMessage } from "../src/shared/messages.ts";
import { WORLD_SOUNDS } from "../src/shared/worldSounds.ts";

const ROOT = path.join(import.meta.dirname, "..");
const FILES = readdirSync(path.join(ROOT, "www/sounds")).filter(
  (file) => !file.startsWith("."),
);

describe("the sound table", () => {
  it("has everything the server can announce, and what only we hear", () => {
    const known = new Set<string>(WORLD_SOUNDS);
    assert.deepEqual(
      SOUND_NAMES.filter((name) => !known.has(name)),
      ["inventory_back", "inventory_forward"],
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
    assert.ok(!allows("hit_grunt0"), "variants are up to the client");
  });

  it("has a different placeholder for each", () => {
    const placeholders = Object.values(PLACEHOLDERS).map(String);
    assert.equal(new Set(placeholders).size, SOUND_NAMES.length);
  });

  it("is documented in full for whoever records the sounds", () => {
    const doc = readFileSync(path.join(ROOT, "docs/sounds.md"), "utf-8");
    const [wired] = doc.split("## Proposed");
    const listed = [...wired!.matchAll(/^\| `([a-z_]+)`/gm)].map(([, n]) => n);
    assert.deepEqual(listed.sort(), [...SOUND_NAMES].sort());
  });
});

describe("sound files", () => {
  it("are all named after a sound", () => {
    assert.deepEqual(
      FILES.filter((file) => !parseFileName(file)),
      [],
    );
  });

  it("are found by name, with their variants", () => {
    const files = ["eat.mp3", "potion1.mp3", "potion0.mp3", "eat_out.mp3"];
    assert.deepEqual(soundUrls("eat", files), [["/static/sounds/eat.mp3"]]);
    assert.deepEqual(soundUrls("potion", files), [
      ["/static/sounds/potion1.mp3"],
      ["/static/sounds/potion0.mp3"],
    ]);
    assert.deepEqual(soundUrls("door", files), []);
  });

  it("can come in several formats, of which one is the best", () => {
    assert.deepEqual(soundUrls("eat", ["eat.wav", "eat.ogg", "eat.mp3"]), [
      [
        "/static/sounds/eat.mp3",
        "/static/sounds/eat.ogg",
        "/static/sounds/eat.wav",
      ],
    ]);
  });

  it("are ignored if they are something else", () => {
    for (const file of [".DS_Store", "eat.txt", "Eat.mp3", "toString.mp3"]) {
      assert.equal(parseFileName(file), null, file);
    }
  });
});

describe("renderBeeps", () => {
  it("makes quiet beeps, with silence for a rest", () => {
    const samples = renderBeeps([440, 0, 880], 10_000);
    const [first, rest, last] = [0, 900, 1800].map((start) =>
      Math.max(...samples.slice(start, start + 900).map(Math.abs)),
    );
    assert.equal(samples.length, 2700);
    assert.equal(rest, 0);
    for (const peak of [first!, last!]) {
      assert.ok(peak > 0.1 && peak < 0.2, String(peak));
    }
    // It would click if it began or ended with a jolt.
    assert.equal(Math.abs(samples[0]!), 0);
    assert.ok(Math.abs(samples.at(-1)!) < 0.02);
  });
});
