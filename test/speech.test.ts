import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Patch, Tweak } from "../src/client/synth/patch.ts";
import { perform } from "../src/client/synth/perform.ts";
import { Letters, speak } from "../src/client/synth/speech.ts";
import { VOICES } from "../src/shared/voices.ts";

const RATE = 44_100;
/** What one takes up, and how long the last of them goes on after that. */
const VOWEL = 0.0676;
const CONSONANT = 0.0364;
const TAIL = 0.0312;
/** What a letter sounds like here: each has a pitch of its own. */
const pitchOfLetter = (letter: string) =>
  300 + 40 * (letter.charCodeAt(0) - "a".charCodeAt(0));

/** In place of the recordings, which only a browser can decode. */
function makeLetters() {
  const length = 0.15 * RATE;
  const samples = new Float32Array(26 * length);
  for (let i = 0; i < samples.length; i++) {
    const letter = String.fromCharCode(97 + Math.floor(i / length));
    const turn = (2 * Math.PI * pitchOfLetter(letter) * (i % length)) / RATE;
    samples[i] = 0.15 * Math.sin(turn);
  }
  return new Letters(samples, RATE);
}
const letters = makeLetters();

const say = (text: string, voice: Tweak = {}) => speak(letters, text, voice)!;
const secondsOf = (samples: Float32Array) => samples.length / RATE;
const isAbout = (actual: number, expected: number, within = 0.05) =>
  assert.ok(
    Math.abs(actual / expected - 1) < within,
    `${actual} is not about ${expected}`,
  );

const level = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);

/** The pitch from one moment to another, in seconds. */
function pitch(samples: Float32Array, from = 0, to = secondsOf(samples)) {
  const part = samples.slice(from * RATE, to * RATE);
  const rises: number[] = [];
  for (let i = 1; i < part.length; i++) {
    const [a, b] = [part[i - 1]!, part[i]!];
    if (a < 0 && b >= 0) rises.push(i - 1 + a / (a - b));
  }
  return ((rises.length - 1) * RATE) / (rises.at(-1)! - rises[0]!);
}

/** What is wrong with a sound that clicks. */
const biggestStep = (samples: Float32Array) => {
  let most = 0;
  for (let i = 1; i < samples.length; i++) {
    most = Math.max(most, Math.abs(samples[i]! - samples[i - 1]!));
  }
  return most;
};

describe("speak", () => {
  it("says one letter after another, with pauses in between", () => {
    const samples = say("ao. e");
    const pause = 2.2 * 0.052;
    isAbout(secondsOf(samples), 3 * VOWEL + pause + TAIL, 0.01);
    const [o, e] = [VOWEL, 2 * VOWEL + pause];
    // It goes up and down a little, by a semitone or two.
    isAbout(pitch(samples, 0, VOWEL), pitchOfLetter("a"), 0.13);
    isAbout(pitch(samples, o + TAIL, o + VOWEL), pitchOfLetter("o"), 0.13);
    isAbout(pitch(samples, e, e + VOWEL), pitchOfLetter("e"), 0.13);
    const silence = samples.slice((2 * VOWEL + TAIL + 0.002) * RATE, e * RATE);
    assert.equal(level(silence), 0);
  });

  it("lets each letter run on under the next, without a gap", () => {
    for (const text of ["lemon", "mole", "anemone"]) {
      const samples = say(text);
      const usual = level(samples);
      for (let at = 0.005; at < secondsOf(samples) - TAIL - 0.01; at += 0.005) {
        const part = samples.slice(at * RATE, (at + 0.01) * RATE);
        assert.ok(level(part) > usual * 0.3, `${text}: a gap at ${at} s`);
      }
    }
  });

  it("does not make a syllable of every consonant", () => {
    isAbout(secondsOf(say("nemo")), 2 * VOWEL + 2 * CONSONANT + TAIL, 0.01);
    // These are written with more letters than they are said with.
    isAbout(secondsOf(say("when")), secondsOf(say("wen")), 0.001);
    isAbout(secondsOf(say("getting")), secondsOf(say("geting")), 0.001);
    isAbout(secondsOf(say("nice")), secondsOf(say("nise")), 0.001);
  });

  it("makes the letters that are only air of noise", () => {
    for (const letter of "fhst") {
      // The recordings in this test are tones, which would rise far less often.
      assert.ok(pitch(say(letter)) > 1000, letter);
    }
    const isThere = (text: string) =>
      level(say(text).slice((VOWEL + TAIL) * RATE, (VOWEL + 0.05) * RATE));
    assert.ok(isThere("assss") > 0.005);
  });

  it("has nothing to say without any letters", () => {
    for (const text of ["", "  ", "...", "?!", "🙂 🙂"]) {
      assert.equal(speak(letters, text, {}), null, JSON.stringify(text));
    }
  });

  it("speaks any language, in a way", () => {
    for (const text of [
      "привет",
      "こんにちは",
      "مرحبا",
      "안녕하세요",
      "1234",
    ]) {
      assert.ok(level(say(text)) > 0.01, text);
    }
  });

  it("drops accents", () => {
    isAbout(pitch(say("é")), pitchOfLetter("e"), 0.13);
  });

  it("does not stop for an apostrophe", () => {
    isAbout(secondsOf(say("don't")), secondsOf(say("dont")), 0.001);
  });

  it("is higher or lower, slower or quicker, by voice", () => {
    isAbout(pitch(say("o", { pitch: -12 })), pitchOfLetter("o") / 2, 0.13);
    isAbout(pitch(say("o", { pitch: 7 })), pitchOfLetter("o") * 1.5, 0.13);
    isAbout(
      secondsOf(say("melon", { length: 1 })),
      2 * secondsOf(say("melon")),
      0.01,
    );
    isAbout(level(say("o", { level: -6 })), level(say("o")) / 2, 0.1);
  });

  it("holds a letter for as long as it is written, without a click", () => {
    const samples = say("ooooooo", { pitch: -5 });
    isAbout(secondsOf(samples), 7 * VOWEL + TAIL, 0.01);
    const usual = level(say("o").slice(0.01 * RATE, 0.06 * RATE));
    for (let at = 0.01; at < 7 * VOWEL - 0.05; at += 0.05) {
      const part = samples.slice(at * RATE, (at + 0.05) * RATE);
      isAbout(level(part), usual, 0.1);
    }
    const steepest =
      (2 * Math.PI * pitchOfLetter("o") * usual * Math.SQRT2) / RATE;
    assert.ok(biggestStep(samples) < steepest * 1.5, "it clicks");
  });

  it("goes up at the end of a question, and down otherwise", () => {
    const last = (text: string) => {
      const samples = say(text);
      const end = secondsOf(samples);
      return pitch(samples, end - TAIL - 0.03, end - 0.005);
    };
    assert.ok(last("is it you no?") > pitchOfLetter("o") * 1.2);
    assert.ok(last("is it you no.") < pitchOfLetter("o"));
  });

  it("is louder when shouted, but not for a capital at the start", () => {
    const usual = level(say("mole"));
    isAbout(level(say("Mole")), usual, 0.1);
    isAbout(level(say("MOLE")), usual * 1.58, 0.1);
    isAbout(level(say("mole!")), usual * 1.58, 0.1);
  });

  it("cuts long lines short", () => {
    // In full that would be over 3 seconds.
    const long = say(
      "where did everybody put all of my trousers and umbrellas yesterday evening",
    );
    assert.ok(secondsOf(long) < 2.2, `${secondsOf(long)} s`);

    const endless = say("blah ".repeat(400));
    isAbout(secondsOf(endless), 2.5, 0.01);
    assert.ok(Math.abs(endless.at(-1)!) < 0.001, "it is cut off");
  });

  it("is hoarse without being much louder", () => {
    const clear = say("aaaaaa");
    const hoarse = say("aaaaaa", { grit: 0.7 });
    const ratio = level(hoarse) / level(clear);
    assert.ok(ratio > 0.5 && ratio < 1.5, `${ratio} times as loud`);
    assert.ok(biggestStep(hoarse) > biggestStep(clear) * 1.5);
  });

  for (const [who, voice] of Object.entries(VOICES)) {
    it(`is never too loud, or broken: ${who}`, () => {
      for (const text of ["Braainsss...", "NOOOO! Why me?", "ow", "tsst"]) {
        const samples = say(text, voice);
        assert.ok(samples.every(Number.isFinite));
        assert.ok(samples.every((sample) => Math.abs(sample) <= 1));
        assert.ok(level(samples) > 0.005);
      }
    });
  }
});

describe("perform", () => {
  const patch: Patch = {
    layers: [{ wave: "sine", pitch: 2000, hold: 0.9, decay: 0.1 }],
    say: "oh",
    args: { force: { length: 0.5, level: 6 } },
  };
  const voice = { pitch: 0 };

  it("says the words if there is somebody to say them", () => {
    isAbout(
      secondsOf(perform(patch, { voice }, letters, RATE)),
      secondsOf(say("oh")),
      0.01,
    );
  });

  it("plays the layers if there is not, or if there are no letters", () => {
    const { say: _, ...wordless } = patch;
    for (const samples of [
      perform(patch, {}, letters, RATE),
      perform(patch, { voice: null }, letters, RATE),
      perform(patch, { voice }, null, RATE),
      perform(wordless, { voice }, letters, RATE),
    ]) {
      isAbout(secondsOf(samples), 1);
      isAbout(pitch(samples), 2000);
    }
  });

  it("goes by what happened, where 0.5 is nothing special", () => {
    const by = (force: number) =>
      perform(patch, { args: { force } }, letters, RATE);
    isAbout(secondsOf(by(0.5)), 1);
    isAbout(secondsOf(by(1)), 1.5);
    isAbout(secondsOf(by(0)), 0.5);
    isAbout(level(by(1)), level(by(0)) * 4);
    // A blow is nothing to a sound that does not say what it does.
    isAbout(secondsOf(perform(patch, { args: { weight: 1 } }, null, RATE)), 1);
  });

  it("is said according to what happened, too", () => {
    const hard = perform(patch, { voice, args: { force: 1 } }, letters, RATE);
    isAbout(secondsOf(hard), 1.5 * secondsOf(say("oh")), 0.01);
  });
});
