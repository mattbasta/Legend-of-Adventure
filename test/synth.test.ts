import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

import { FOOTWEAR } from "../src/client/footsteps.ts";
import {
  AMBIENT_SOUNDS,
  SOUND_NAMES,
  STEP_SOUNDS,
} from "../src/client/soundTable.ts";
import {
  formatOwn,
  GAME_PATCHES,
  isChanged,
  readFile,
  withOwn,
} from "../src/client/synth/gamePatches.ts";
import {
  addTweaks,
  formatPatches,
  type Layer,
  MAX_LAYERS,
  type Patch,
  parsePatch,
  parsePatches,
  settingOf,
  type Tweak,
  TWEAK_NAMES,
  tweakBy,
  wordsOf,
} from "../src/client/synth/patch.ts";
import { makeEcho } from "../src/client/synth/echo.ts";
import { chance, render } from "../src/client/synth/render.ts";
import { Takes } from "../src/client/synth/takes.ts";

const RATE = 44_100;
const FILE = path.join(import.meta.dirname, "../src/client/synth/patches.json");

const one = (layer: Omit<Layer, "wave">, wave: Layer["wave"] = "sine") =>
  ({ layers: [{ wave, ...layer }] }) satisfies Patch;
const make = (layer: Omit<Layer, "wave">, tweak: Tweak = {}) =>
  render(one(layer), tweak, RATE);

const peak = (samples: Float32Array) =>
  samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);

/** The pitch of a plain wave, from how often it goes from below zero to above. */
function pitchOf(samples: Float32Array) {
  let rises = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i - 1]! < 0 && samples[i]! >= 0) rises++;
  }
  return (rises * RATE) / samples.length;
}

/** How much of a wave of this pitch there is in a sound. */
function strength(samples: Float32Array, hertz: number) {
  let [re, im] = [0, 0];
  samples.forEach((sample, i) => {
    const turn = (2 * Math.PI * hertz * i) / RATE;
    re += sample * Math.cos(turn);
    im += sample * Math.sin(turn);
  });
  return (2 * Math.hypot(re, im)) / samples.length;
}

const isAbout = (actual: number, expected: number, within = 0.05) =>
  assert.ok(
    Math.abs(actual / expected - 1) < within,
    `${actual} is not about ${expected}`,
  );

describe("the game's sounds", () => {
  it("are in the file the way the editor saves them", () => {
    assert.equal(readFileSync(FILE, "utf-8"), formatPatches(GAME_PATCHES));
  });

  it("are all there, and nothing else is", () => {
    const names = Object.keys(JSON.parse(readFileSync(FILE, "utf-8")));
    assert.deepEqual(names.sort(), [...SOUND_NAMES].sort());
  });

  const quiet = new Set<string>([...AMBIENT_SOUNDS, ...STEP_SOUNDS]);
  for (const name of SOUND_NAMES) {
    it(`come out well however chance has it: ${name}`, () => {
      const patch = GAME_PATCHES[name];
      // What is in the background may be quiet, but has to be there.
      const least = quiet.has(name) ? 0.05 : 0.1;
      const extreme = (sign: number): Tweak =>
        Object.fromEntries(
          TWEAK_NAMES.map((t) => [t, sign * (patch.vary?.[t] ?? 0)]),
        );
      const all = { weight: 1, force: 1 };
      const none = { weight: 0, force: 0 };
      for (const tweak of [
        {},
        addTweaks(extreme(1), tweakBy(patch, all)),
        addTweaks(extreme(-1), tweakBy(patch, none)),
      ]) {
        const samples = render(patch, tweak, RATE);
        assert.ok(samples.every(Number.isFinite));
        const loudest = peak(samples);
        assert.ok(loudest > least && loudest <= 1.000001, String(loudest));
        assert.ok(samples.length < 3 * RATE, "it is too long");
        // Or it would click.
        assert.ok(Math.abs(samples.at(-1)!) < 0.01, "it is cut off");
      }
    });
  }
});

describe("footsteps", () => {
  for (const name of STEP_SOUNDS) {
    it(`are short, and heavier ones louder, whatever is on the foot: ${name}`, () => {
      const patch = GAME_PATCHES[name];
      const volume = (samples: Float32Array) =>
        samples.reduce((sum, sample) => sum + sample * sample, 0);
      for (const [footwear, tweak] of Object.entries(FOOTWEAR)) {
        const step = (weight: number) =>
          render(patch, addTweaks(tweakBy(patch, { weight }), tweak), RATE);
        const [light, heavy] = [step(0.1), step(1)];
        assert.ok(volume(heavy) > volume(light) * 2, footwear);
        assert.ok(peak(light) > 0.03 && peak(heavy) < 1, footwear);
        // Nobody's next step comes before the last one is over.
        assert.ok(heavy.length < RATE / 4, footwear);
      }
    });
  }
});

it("the death waker summons for as long as it shakes", () => {
  const { length } = render(GAME_PATCHES.death_waker_summon, {}, RATE);
  isAbout(length / RATE, 2.5, 0.02);
});

describe("a file of sounds", () => {
  it("need not have all of them", () => {
    const { patches, count } = readFile(
      JSON.stringify({ potion: GAME_PATCHES.potion }),
    );
    assert.equal(count, 1);
    assert.deepEqual(patches, { potion: GAME_PATCHES.potion });
  });

  it("says what is wrong with it", () => {
    assert.throws(() => readFile("{}"), /None of its sounds are in this game/);
    assert.throws(() => readFile("not a file of sounds"), SyntaxError);
  });
});

describe("render", () => {
  it("makes a wave of the length, pitch and level asked for", () => {
    const samples = make({ pitch: 500, hold: 0.4, decay: 0.1, level: 0.3 });
    isAbout(samples.length / RATE, 0.502);
    isAbout(pitchOf(samples), 500);
    isAbout(peak(samples), 0.3);
  });

  it("slides and jumps by semitones", () => {
    const sound = { pitch: 400, hold: 1, decay: 0.005 };
    const end = (layer: Omit<Layer, "wave">) =>
      pitchOf(make({ ...sound, ...layer }).slice(0.9 * RATE, RATE));
    isAbout(end({ slide: 12 }), 780);
    isAbout(end({ jump: 12, jumpAt: 0.5 }), 800);
    isAbout(end({ jump: -12, jumpAt: 0.5 }), 200);
  });

  it("starts and repeats when it is told to", () => {
    const samples = make({ at: 0.1, decay: 0.05, times: 3, every: 0.1 });
    const isLoud = (from: number) =>
      peak(samples.slice(from * RATE, (from + 0.02) * RATE)) > 0.1;
    assert.deepEqual([0, 0.1, 0.17, 0.2, 0.27, 0.3].map(isLoud), [
      false,
      true,
      false,
      true,
      false,
      true,
    ]);
    isAbout(samples.length / RATE, 0.352);
  });

  it("repeats unevenly if it is told to, in time and in pitch", () => {
    const sound = {
      pitch: 1000,
      hold: 0.05,
      decay: 0.01,
      times: 2,
      every: 0.2,
    };
    const starts = new Set<number>();
    const pitches = new Set<number>();
    for (let i = 0; i < 20; i++) {
      const samples = make({ ...sound, uneven: 0.5 });
      // It is silent from the end of the one until the other.
      const last = samples.slice(0.17 * RATE);
      const start = 0.17 + last.findIndex((sample) => sample !== 0) / RATE;
      assert.ok(start > 0.199 && start < 0.301, `at ${start}`);
      starts.add(start);
      const pitch = pitchOf(last.slice((start - 0.17) * RATE).slice(0, 2000));
      assert.ok(pitch > 680 && pitch < 1450, `${pitch} Hz`);
      pitches.add(Math.round(pitch / 50));
    }
    assert.ok(starts.size > 10);
    assert.ok(pitches.size > 3);
  });

  it("filters what is above or below", () => {
    const sound = { hold: 0.2, decay: 0.01, level: 0.5 };
    const loud = (layer: Omit<Layer, "wave">) =>
      peak(make({ ...sound, ...layer }).slice(0.1 * RATE, 0.2 * RATE));
    assert.ok(loud({ pitch: 4000, low: 400 }) < 0.05);
    isAbout(loud({ pitch: 100, low: 4000 }), 0.5);
    assert.ok(loud({ pitch: 100, high: 2000 }) < 0.05);
    isAbout(loud({ pitch: 4000, high: 100 }), 0.5);
  });

  describe("with a mouth", () => {
    const VOICE: Layer = { wave: "saw", pitch: 100, hold: 0.9, decay: 0.1 };
    const speak = (layer: Omit<Layer, "wave">, tweak: Tweak = {}) =>
      render({ layers: [{ ...VOICE, mouth: 1, ...layer }] }, tweak, RATE);
    /**
     * Where the second resonance is: above 1 near that of "oo", below 1 near that
     * of "ee", and 1 without a mouth.
     */
    const ooToEe = (samples: Float32Array, size = 1) =>
      (strength(samples, 900 * size) * 900) /
      (strength(samples, 2300 * size) * 2300);
    const from = (samples: Float32Array, seconds: number) =>
      samples.slice(seconds * RATE, (seconds + 0.1) * RATE);

    it("says the vowel that it is told to", () => {
      isAbout(ooToEe(from(speak({ mouth: 0 }), 0.3)), 1);
      assert.ok(ooToEe(from(speak({ vowel: 0 }), 0.3)) > 1.4);
      assert.ok(ooToEe(from(speak({ vowel: 4 }), 0.3)) < 0.6);
    });

    it("goes from one vowel to another", () => {
      const samples = speak({ vowel: 0, vowelSlide: 4 });
      assert.ok(ooToEe(from(samples, 0)) > 1.4);
      assert.ok(ooToEe(from(samples, 0.9)) < 0.6);
    });

    it("sounds bigger with a longer throat, at the same pitch", () => {
      const samples = from(speak({ vowel: 4, throat: 2, pitch: 50 }), 0.3);
      assert.ok(ooToEe(samples, 0.5) < 0.6);
      assert.ok(strength(samples, 50) > strength(samples, 70) * 5);
      const small = from(speak({ vowel: 0 }, { bright: 1 }), 0.3);
      assert.ok(ooToEe(small, 2) > 1.4);
    });

    it("can be half open, and is not there at first", () => {
      const loud = (mouth: number) =>
        strength(from(speak({ mouth, vowel: 0 }), 0.3), 2300);
      assert.ok(loud(0) > loud(0.5) && loud(0.5) > loud(1));
      assert.equal(settingOf(VOICE, "mouth"), 0);
    });
  });

  it("goes by a tweak", () => {
    const sound = { pitch: 500, hold: 0.4, decay: 0.1, level: 0.4 };
    const samples = make(sound, { pitch: 12, length: 0.5, level: -6 });
    isAbout(pitchOf(samples), 1000);
    isAbout(samples.length / RATE, 0.753);
    isAbout(peak(samples), 0.2);
  });

  it("stays in bounds with everything at its worst", () => {
    const layer: Layer = {
      wave: "noise",
      level: 1,
      punch: 1,
      hold: 1,
      decay: 2,
      times: 12,
      every: 0.5,
      low: 50,
      lowSlide: 6,
      resonance: 0.95,
      wobble: 12,
      wobbleRate: 60,
      mouth: 1,
      vowelSlide: 4,
      throat: 0.4,
    };
    const patch = { layers: Array.from({ length: MAX_LAYERS }, () => layer) };
    const samples = render(patch, { pitch: 12, bright: 2, level: 12 }, RATE);
    assert.ok(samples.every(Number.isFinite));
    isAbout(peak(samples), 1);
    assert.equal(samples.length, 5 * RATE);
    assert.equal(Math.abs(samples.at(-1)!), 0);
  });
});

describe("makeEcho", () => {
  const echo = { seconds: 1, delay: 0.02, low: 2000 };
  const loudness = (samples: Float32Array, from: number) =>
    Math.hypot(...samples.slice(from * RATE, (from + 0.05) * RATE));

  it("comes after a moment, and fades to nothing", () => {
    for (const samples of makeEcho(echo, RATE)) {
      isAbout(samples.length / RATE, 1.02);
      assert.ok(samples.slice(0, 0.02 * RATE).every((s) => s === 0));
      const loud = [0.02, 0.3, 0.6, 0.9].map((at) => loudness(samples, at));
      assert.deepEqual(
        loud.toSorted((a, b) => b - a),
        loud,
      );
      assert.ok(loud.at(-1)! < loud[0]! / 100);
    }
  });

  it("is duller the lower it goes, and not the same for both ears", () => {
    const [left, right] = makeEcho(echo, RATE);
    assert.notDeepEqual(left, right);
    const sharpness = (samples: Float32Array) => {
      let [steps, all] = [0, 0];
      for (let i = 1; i < samples.length; i++) {
        steps += (samples[i]! - samples[i - 1]!) ** 2;
        all += samples[i]! ** 2;
      }
      return steps / all;
    };
    const [dark] = makeEcho({ ...echo, low: 400 }, RATE);
    assert.ok(sharpness(dark) < sharpness(left) / 2);
  });
});

describe("chance", () => {
  it("stays within how far a sound may vary, and is not always the same", () => {
    const vary = { pitch: 2, length: 0.1 };
    const tweaks = Array.from({ length: 200 }, () => chance(vary));
    for (const tweak of tweaks) {
      assert.deepEqual(Object.keys(tweak).sort(), ["length", "pitch"]);
      assert.ok(Math.abs(tweak.pitch!) <= 2);
      assert.ok(Math.abs(tweak.length!) <= 0.1);
    }
    assert.ok(new Set(tweaks.map(({ pitch }) => pitch)).size > 100);
    assert.deepEqual(chance(), {});
  });
});

describe("reading a file of sounds", () => {
  const layers = [{ wave: "sine", pitch: 500 }];

  it("keeps numbers within their limits, and drops what it does not know", () => {
    const file = {
      layers: [{ wave: "saw", pitch: 1e9, level: -1, decay: 0.15, warp: 9 }],
      vary: { pitch: 99, length: 0 },
      author: "me",
    };
    assert.deepEqual(parsePatch(file, "eat"), {
      layers: [{ wave: "saw", level: 0, pitch: 12_000 }],
      vary: { pitch: 12 },
    });
  });

  it("keeps words, and what arguments do, which may be less of something", () => {
    const file = {
      layers,
      say: " ow,, oof ",
      args: { force: { pitch: -99, level: 3 }, weight: {}, mood: { pitch: 1 } },
    };
    const patch = parsePatch(file, "eat");
    assert.deepEqual(patch, {
      layers,
      say: "ow,, oof",
      args: { force: { pitch: -12, level: 3 } },
    });
    assert.deepEqual(wordsOf(patch), ["ow", "oof"]);
    assert.deepEqual(parsePatch({ layers, say: " ", args: {} }, "eat"), {
      layers,
    });
  });

  it("says what is wrong", () => {
    const cases: [unknown, RegExp][] = [
      [null, /no layers/],
      [{ layers: [] }, /1 to 8 layers/],
      [{ layers: Array(9).fill(layers[0]) }, /1 to 8 layers/],
      [{ layers: [7] }, /layer 1 is not a layer/],
      [{ layers: [...layers, { wave: "zap" }] }, /layer 2: "wave"/],
      [{ layers: [{ wave: "sine", pitch: "high" }] }, /"pitch" has to be/],
      [{ layers: [{ wave: "sine", pitch: null }] }, /"pitch" has to be/],
      [{ layers, vary: 3 }, /"vary"/],
      [{ layers, say: ["ow"] }, /"say" has to be/],
      [{ layers, say: "a".repeat(201) }, /"say" has to be/],
      [{ layers, args: 3 }, /"args"/],
      [{ layers, args: { force: "much" } }, /force is not a list/],
      [{ layers, args: { force: { pitch: "up" } } }, /"pitch" has to be/],
    ];
    for (const [value, message] of cases) {
      assert.throws(() => parsePatch(value, "eat"), message);
    }
  });

  it("takes the sounds it has a use for, and need not find them all", () => {
    const file = { eat: { layers }, burp: 5, __proto__: null };
    assert.deepEqual(parsePatches(file, ["eat", "door"]), { eat: { layers } });
    assert.throws(() => parsePatches([], ["eat"]), /not a list of sounds/);
  });
});

describe("somebody's own sounds", () => {
  const layers: Layer[] = [{ wave: "sine", pitch: 500 }];
  const own = { ...GAME_PATCHES, eat: { layers } };

  it("are remembered without the game's, and put over them again", () => {
    assert.ok(isChanged(own, "eat"));
    assert.ok(!isChanged(own, "door"));
    const text = formatOwn(own)!;
    assert.deepEqual(JSON.parse(text), { eat: { layers } });
    assert.deepEqual(withOwn(text), own);
  });

  it("are nothing to remember when they are the game's", () => {
    assert.equal(formatOwn(GAME_PATCHES), null);
    assert.equal(formatOwn(withOwn(formatPatches(GAME_PATCHES))), null);
  });
});

describe("Takes", () => {
  function harness() {
    const idle: (() => void)[] = [];
    let count = 0;
    const takes = new Takes<string, string>({
      render: (name) => `${name} ${++count}`,
      whenIdle: (callback) => idle.push(callback),
    });
    return { takes, idle, rest: () => idle.shift()?.() };
  }

  it("renders one sound at a time while idle, and never plays one twice", () => {
    const { takes, idle, rest } = harness();
    takes.prepare(["eat", "door"]);
    assert.equal(idle.length, 1);
    rest();
    assert.equal(idle.length, 1);
    rest();
    assert.equal(idle.length, 0);

    assert.equal(takes.take("eat"), "eat 1");
    rest();
    assert.equal(takes.take("eat"), "eat 3");
    assert.equal(takes.take("door"), "door 2");
  });

  it("does not keep a sound waiting that is not ready", () => {
    const { takes, rest } = harness();
    assert.equal(takes.take("eat"), "eat 1");
    assert.equal(takes.take("eat"), "eat 2");
    rest();
    assert.equal(takes.take("eat"), "eat 3");
  });

  it("forgets what it had when the sounds change", () => {
    const { takes, rest } = harness();
    takes.prepare(["eat"]);
    rest();
    takes.prepare(["eat"]);
    assert.equal(takes.take("eat"), "eat 2");
  });
});
