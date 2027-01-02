import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { heartFrames } from "../src/client/heartFrames.ts";
import { artOf } from "../src/client/itemArt.ts";
import { WEAPON_PREFIXES, WEAPONS } from "../src/entities/constants.ts";

describe("heartFrames", () => {
  it("is ten full hearts for full health, and ten empty ones for none", () => {
    assert.deepEqual(heartFrames(100), Array(10).fill(9));
    assert.deepEqual(heartFrames(0), Array(10).fill(0));
  });

  it("fills the hearts from the left, the last of them in part", () => {
    assert.deepEqual(heartFrames(72), [9, 9, 9, 9, 9, 9, 9, 2, 0, 0]);
    assert.deepEqual(heartFrames(5), [5, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("stays within the pictures there are", () => {
    assert.deepEqual(heartFrames(-20), Array(10).fill(0));
    assert.deepEqual(heartFrames(250), Array(10).fill(9));
  });
});

describe("artOf", () => {
  it("finds food and potions", () => {
    assert.deepEqual(artOf("f0"), { x: 0, y: 0, kind: "Food", level: null });
    assert.deepEqual(artOf("f7"), { x: 48, y: 24, kind: "Food", level: null });
    assert.deepEqual(artOf("p6"), {
      x: 24,
      y: 144,
      kind: "Potion",
      level: null,
    });
  });

  it("finds weapons, and how strong they are", () => {
    assert.deepEqual(artOf("wsw.plain.12"), {
      x: 120,
      y: 0,
      kind: "Weapon",
      level: "12",
    });
  });

  it("has a place of its own for every weapon of the server", () => {
    const places = new Set<string>();
    const weapons = Object.keys(WEAPONS);
    const prefixes = Object.keys(WEAPON_PREFIXES);
    for (const weapon of weapons) {
      for (const prefix of prefixes) {
        const { x, y } = artOf(`w${weapon}.${prefix}.1`);
        assert.ok(x >= 120 && x < 456 && y >= 0 && y < 360, weapon + prefix);
        places.add(`${x} ${y}`);
      }
    }
    assert.equal(places.size, weapons.length * prefixes.length);
  });
});
