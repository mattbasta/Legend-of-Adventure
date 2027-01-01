import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Patch, Tweak } from "../src/client/synth/patch.ts";
import { perform } from "../src/client/synth/perform.ts";
import { Letters, speak } from "../src/client/synth/speech.ts";
import { VOICES } from "../src/shared/voices.ts";

const RATE = 44_100;
const LETTER = 0.075;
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
    const samples = say("me do");
    isAbout(secondsOf(samples), 4.6 * LETTER, 0.01);
    ["m", "e", null, "d", "o"].forEach((letter, i) => {
      // The pause is the shorter one.
      const at = (i > 2 ? i - 0.4 : i) * LETTER;
      if (letter === null) {
        assert.equal(level(samples.slice(at * RATE, (at + 0.04) * RATE)), 0);
      } else {
        const heard = pitch(samples, at + 0.01, at + 0.06);
        // It goes up and down a little, by a semitone or two.
        isAbout(heard, pitchOfLetter(letter), 0.13);
      }
    });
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
    isAbout(pitch(say("é"), 0.01, 0.06), pitchOfLetter("e"), 0.13);
  });

  it("does not stop for an apostrophe", () => {
    isAbout(secondsOf(say("don't")), 4 * LETTER, 0.01);
  });

  it("is higher or lower, slower or quicker, by voice", () => {
    isAbout(pitch(say("o", { pitch: -12 })), pitchOfLetter("o") / 2, 0.13);
    isAbout(pitch(say("o", { pitch: 7 })), pitchOfLetter("o") * 1.5, 0.13);
    isAbout(secondsOf(say("hello", { length: 1 })), 10 * LETTER, 0.01);
    isAbout(level(say("o", { level: -6 })), level(say("o")) / 2, 0.1);
  });

  it("holds a letter for as long as it is written, without a click", () => {
    const samples = say("ooooooo", { pitch: -5 });
    isAbout(secondsOf(samples), 7 * LETTER, 0.01);
    const usual = level(say("o").slice(0.01 * RATE, 0.06 * RATE));
    for (let i = 0; i < 7; i++) {
      const part = samples.slice(i * 0.075 * RATE, (i * 0.075 + 0.06) * RATE);
      isAbout(level(part), usual, 0.1);
    }
    const steepest = (2 * Math.PI * pitchOfLetter("o") * 0.15) / RATE;
    assert.ok(biggestStep(samples) < steepest * 1.5, "it clicks");
  });

  it("goes up at the end of a question, and down otherwise", () => {
    const last = (text: string) => {
      const samples = say(text);
      const end = secondsOf(samples);
      return pitch(samples, end - 0.065, end - 0.01);
    };
    assert.ok(last("is it so?") > pitchOfLetter("o") * 1.2);
    assert.ok(last("it is so.") < pitchOfLetter("o"));
  });

  it("is louder when shouted, but not for a capital at the start", () => {
    const usual = level(say("halt"));
    isAbout(level(say("Halt")), usual, 0.1);
    isAbout(level(say("HALT")), usual * 1.58, 0.1);
    isAbout(level(say("halt!")), usual * 1.58, 0.1);
  });

  it("cuts long lines short", () => {
    // In full that would be 3.1 seconds.
    const long = say("where did everybody put all of my trousers");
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
      for (const text of ["UURrrrrGGHHHH", "NOOOO! Why me?", "ugh"]) {
        const samples = say(text, voice);
        assert.ok(samples.every(Number.isFinite));
        assert.ok(samples.every((sample) => Math.abs(sample) <= 1));
        assert.ok(level(samples) > 0.02);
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
      2 * LETTER,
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
    isAbout(secondsOf(hard), 3 * LETTER, 0.01);
  });
});
