import { describe, it } from "node:test";
import * as assert from "assert";

import type { Animat } from "../src/entities/animat.ts";
import { weightOf } from "../src/entities/entity.ts";
import { Bully } from "../src/entities/species/bully.ts";
import { Child } from "../src/entities/species/child.ts";
import { DeathWaker } from "../src/entities/species/deathWaker.ts";
import { Homely } from "../src/entities/species/homely.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { Soldier } from "../src/entities/species/soldier.ts";
import { Trader } from "../src/entities/species/trader.ts";
import { Wolf } from "../src/entities/species/wolf.ts";
import { Zombie } from "../src/entities/species/zombie.ts";
import { voiceOf } from "../src/entities/voice.ts";
import { serverMessage } from "../src/shared/messages.ts";
import { type Voice, VOICES } from "../src/shared/voices.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

const KINDS: ReadonlyArray<
  [kind: new (region: FakeRegion) => Animat, voice: Voice | null]
> = [
  [Bully, VOICES.bully],
  [Child, VOICES.child],
  [Soldier, VOICES.soldier],
  [Trader, VOICES.man],
  [Zombie, VOICES.zombie],
  [DeathWaker, null],
  [Sheep, null],
  [Wolf, null],
];

const isLike = (voice: Voice, kind: Voice) =>
  Math.abs(voice.pitch - kind.pitch) <= 1.2 &&
  Math.abs(voice.length! - (kind.length ?? 0)) <= 0.061 &&
  voice.grit === kind.grit;

describe("voices", () => {
  for (const [Kind, voice] of KINDS) {
    it(`belong to those who talk: ${Kind.name}`, () => {
      const region = new FakeRegion();
      const entity = region.place(new Kind(region), 50, 50);
      if (voice) assert.ok(isLike(entity.voice!, voice));
      else assert.strictEqual(entity.voice, null);
    });
  }

  it("go with the face and the name", () => {
    const men = ["Carl", "Jordan", "Kip", "Sips", "Bob", "Bilbo"];
    for (let seed = 0; seed < 100; seed++) {
      const region = new FakeRegion({ seed });
      const { image, nametag, voice } = region.place(
        new Homely(region),
        50,
        50,
      );
      if (image.startsWith("old_woman")) {
        assert.ok(isLike(voice!, VOICES.oldWoman));
        assert.ok(!men.includes(nametag!), nametag!);
      } else {
        assert.notStrictEqual(nametag, "Grandma");
        const kind = image === "homely2" ? VOICES.woman : VOICES.man;
        assert.ok(isLike(voice!, kind));
      }
    }
  });

  it("are for life, and nobody else's", () => {
    const eids = Array.from({ length: 50 }, (_, i) => `entity${i}`);
    const voices = eids.map((eid) => voiceOf(VOICES.man, eid));
    assert.deepStrictEqual(
      voices,
      eids.map((eid) => voiceOf(VOICES.man, eid)),
    );
    const pitches = voices.map(({ pitch }) => pitch);
    assert.ok(new Set(pitches).size > 40);
    // From one end to the other.
    assert.ok(Math.min(...pitches) < VOICES.man.pitch - 0.8);
    assert.ok(Math.max(...pitches) > VOICES.man.pitch + 0.8);
  });

  it("are the same after a trip over the wire", () => {
    // JSON has no -0, which is what a little less than nothing is rounded to.
    for (let i = 0; i < 500; i++) {
      const voice = voiceOf(VOICES.man, `entity${i}`);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(voice)), voice);
    }
  });

  it("are told to whoever meets them, and not again at every turn", () => {
    const region = new FakeRegion();
    const child = region.place(new Child(region), 50, 50);
    const entity = child.snapshot();
    assert.deepStrictEqual(entity.voice, child.voice);
    const message = { type: "entityAdded", origin: child.eid, entity };
    assert.deepStrictEqual(serverMessage.parse(message), message);
    assert.ok(!("voice" in child.describe()));
  });
});

describe("how heavy a weapon is", () => {
  it("goes by its kind, whatever else it is", () => {
    const order = ["bo", "st", "sw", "ma", "ax", "ha"].map((kind) =>
      weightOf(`w${kind}.plain.1`),
    );
    assert.deepStrictEqual(
      order,
      [...order].sort((a, b) => a - b),
    );
    assert.strictEqual(weightOf("wha.ether.9"), 1);
  });

  it("is nothing special for what is not an item", () => {
    assert.strictEqual(weightOf("wsp.soldier"), 0.5);
  });
});
