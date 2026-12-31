import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

import {
  parseFileName,
  PRIVATE_SOUNDS,
  RECORDED_NAMES,
  soundUrls,
  SYNTHESIZED_NAMES,
} from "../src/client/soundTable.ts";
import { serverMessage } from "../src/shared/messages.ts";
import { WORLD_SOUNDS } from "../src/shared/worldSounds.ts";

const SOUND_NAMES = [...RECORDED_NAMES, ...SYNTHESIZED_NAMES];
const ROOT = path.join(import.meta.dirname, "..");
const FILES = readdirSync(path.join(ROOT, "www/sounds")).filter(
  (file) => !file.startsWith("."),
);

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
    assert.ok(!allows("hit_grunt0"), "variants are up to the client");
  });

  it("is documented in full", () => {
    const doc = readFileSync(path.join(ROOT, "docs/sounds.md"), "utf-8");
    const [wired] = doc.split("## Proposed");
    const listed = [...wired!.matchAll(/^\| `([a-z_]+)`/gm)].map(([, n]) => n);
    assert.deepEqual(listed.sort(), [...SOUND_NAMES].sort());
  });
});

describe("sound files", () => {
  it("exist for everything that cannot be synthesized", () => {
    for (const name of RECORDED_NAMES) {
      assert.notEqual(soundUrls(name, FILES).length, 0, name);
    }
  });

  it("are all named after a sound", () => {
    assert.deepEqual(
      FILES.filter((file) => !parseFileName(file)),
      [],
    );
  });

  it("are found by name, with their variants", () => {
    const files = ["bleat.mp3", "hit_grunt1.mp3", "hit_grunt0.mp3"];
    assert.deepEqual(soundUrls("bleat", files), [["/static/sounds/bleat.mp3"]]);
    assert.deepEqual(soundUrls("hit_grunt", files), [
      ["/static/sounds/hit_grunt1.mp3"],
      ["/static/sounds/hit_grunt0.mp3"],
    ]);
    assert.deepEqual(soundUrls("wolf_howl", files), []);
  });

  it("can come in several formats, of which one is the best", () => {
    const files = ["bleat.wav", "bleat.ogg", "bleat.mp3"];
    assert.deepEqual(soundUrls("bleat", files), [
      [
        "/static/sounds/bleat.mp3",
        "/static/sounds/bleat.ogg",
        "/static/sounds/bleat.wav",
      ],
    ]);
  });

  it("are ignored if they are something else", () => {
    for (const file of [
      ".DS_Store",
      "bleat.txt",
      "Bleat.mp3",
      "toString.mp3",
      // These are made by the synthesizer.
      "eat.mp3",
    ]) {
      assert.equal(parseFileName(file), null, file);
    }
  });
});
