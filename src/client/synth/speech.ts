import type { Tweak } from "./patch.ts";

/**
 * Turns text into babble, the way Animal Crossing does: a short recording for each
 * letter, one after another. `letters` are those recordings, from A to Z, each of
 * them LETTER_SECONDS long.
 */

const LETTER_SECONDS = 0.15;
const A = "a".codePointAt(0)!;
const ALPHABET = 26;

/** How long a letter is spoken for. That is less than what was recorded of it. */
const SPOKEN_SECONDS = 0.075;
/** Nobody goes on for longer than this. */
const MOST_SECONDS = 2.5;
/** Of somebody who is cut off there. */
const TRAIL_SECONDS = 0.25;
/** At the edges of a letter, which would click otherwise. */
const IN_SECONDS = 0.003;
const OUT_SECONDS = 0.01;

/** In letters. */
const WORD_PAUSE = 0.6;
const PHRASE_PAUSE = 1.6;

/** In semitones. */
const LILT = 0.8;
const FALL = { from: 1, to: -1.5 };
const QUESTION_RISE = 5;
const SHOUT_HIGHER = 2;
/** In decibels. */
const SHOUT_LOUDER = 4;
/** The letters at the end of a question that go up. */
const RISING_LETTERS = 4;

/**
 * The recorded letters are up to 30 decibels apart. This takes away some of that,
 * without making an F as loud as an A.
 */
const USUAL_LEVEL = 0.15;
const EVENNESS = 0.6;
const MOST_GAIN = 3;

/** What to say for any letter that is not in the alphabet, in no real order. */
const STAND_INS = "abedigolumonakitesu";

/** A letter or, without one, a pause. */
interface Spoken {
  letter: number | null;
  /** As a part of SPOKEN_SECONDS. */
  length: number;
  /** In semitones and decibels, on top of the voice. */
  pitch: number;
  level: number;
}

const isLetter = (char: string) => /[\p{L}\p{N}]/u.test(char);
/** Of a capital that is shouted, and not only the first of a word. */
const isCapital = (char = "") => /\p{Lu}/u.test(char);

function letterOf(char: string): number {
  const code = char.toLowerCase().codePointAt(0)!;
  if (code >= A && code < A + ALPHABET) return code - A;
  return STAND_INS.codePointAt(code % STAND_INS.length)! - A;
}

/** The first and the last letter of each word, which is all there is time for. */
const shorten = (text: string) =>
  text.replace(
    /[\p{L}\p{N}'’]+/gu,
    (word) => word.at(0)! + (word.length > 1 ? word.at(-1)! : ""),
  );

/** What there is to say of a text, which is nothing if it has no letters. */
function read(text: string): Spoken[] {
  const spoken: Spoken[] = [];
  const pause = (length: number) => {
    const last = spoken.at(-1);
    if (!last) return;
    if (last.letter === null) last.length = Math.max(last.length, length);
    else spoken.push({ letter: null, length, pitch: 0, level: 0 });
  };

  const sentences = text
    .normalize("NFD")
    // Accents.
    .replace(/\p{M}/gu, "")
    .match(/[^.!?…\n]+[.!?…\n]*/gu);
  for (const sentence of sentences ?? []) {
    const isQuestion = sentence.includes("?");
    const isShout = sentence.includes("!");
    const chars = [...sentence];
    const count = chars.filter(isLetter).length;
    let index = 0;
    chars.forEach((char, i) => {
      if (isLetter(char)) {
        const progress = count > 1 ? index / (count - 1) : 1;
        const left = count - 1 - index++;
        const isLoud =
          isCapital(char) &&
          (isCapital(chars[i - 1]) || isCapital(chars[i + 1]));
        spoken.push({
          letter: letterOf(char),
          length: 1,
          pitch:
            (isQuestion
              ? QUESTION_RISE * Math.max(1 - left / RISING_LETTERS, 0)
              : FALL.from + (FALL.to - FALL.from) * progress) +
            (isShout ? SHOUT_HIGHER : 0) +
            (Math.random() * 2 - 1) * LILT,
          level: isShout || isLoud ? SHOUT_LOUDER : 0,
        });
      } else if (char !== "'" && char !== "’") {
        pause(/\s/.test(char) ? WORD_PAUSE : PHRASE_PAUSE);
      }
    });
    pause(PHRASE_PAUSE);
  }
  if (spoken.at(-1)?.letter === null) spoken.pop();
  return spoken;
}

const lengthOf = (spoken: Spoken[]) =>
  spoken.reduce((sum, { length }) => sum + length, 0);

/** A part in the middle of a recording that can go on for as long as it has to. */
interface Loop {
  end: number;
  length: number;
}

/**
 * Finds the place to go back from, and how far, where the sound is most like what it
 * was. `rate` is that of the recording.
 */
function findLoop(recording: Float32Array, rate: number): Loop {
  const window = Math.round(0.008 * rate);
  let best = { end: 0, length: 0, likeness: -Infinity };
  for (let end = 0.045 * rate; end <= 0.09 * rate; end += 0.005 * rate) {
    const to = Math.round(end);
    for (
      let length = Math.round(0.016 * rate);
      length < to - window;
      length += 2
    ) {
      let product = 0;
      let energy = 1e-9;
      for (let i = to - window; i < to; i += 2) {
        const now = recording[i]!;
        const before = recording[i - length]!;
        product += now * before;
        energy += now * now + before * before;
      }
      // At most 1, and only if they are as loud as each other too.
      const likeness = (2 * product) / energy;
      if (likeness > best.likeness) best = { end: to, length, likeness };
    }
  }
  return best;
}

/** The recordings, and what was found out about them. */
export class Letters {
  /** Of the recordings, and of what is made of them. */
  readonly rate: number;
  private readonly recordings: Float32Array[];
  private readonly gains: number[];
  private readonly loops = new Map<number, Loop>();

  constructor(samples: Float32Array, rate: number) {
    this.rate = rate;
    const length = Math.floor(LETTER_SECONDS * rate);
    this.recordings = Array.from({ length: ALPHABET }, (_, i) =>
      samples.subarray(i * length, (i + 1) * length),
    );
    this.gains = this.recordings.map((recording) => {
      const start = recording.subarray(0, SPOKEN_SECONDS * rate);
      const energy = start.reduce((sum, sample) => sum + sample * sample, 0);
      const level = Math.sqrt(energy / start.length) + 1e-6;
      return Math.min((USUAL_LEVEL / level) ** EVENNESS, MOST_GAIN);
    });
  }

  recordingOf = (letter: number) => this.recordings[letter]!;
  gainOf = (letter: number) => this.gains[letter]!;

  loopOf(letter: number): Loop {
    let loop = this.loops.get(letter);
    if (!loop) {
      loop = findLoop(this.recordingOf(letter), this.rate);
      this.loops.set(letter, loop);
    }
    return loop;
  }
}

/** What a hoarse voice does to what comes by: it rattles, breathes and breaks. */
class Throat {
  private readonly grit: number;
  private readonly rate: number;
  private readonly drive: number;
  /** Takes away what the drive adds, for a voice of USUAL_LEVEL. */
  private readonly level: number;
  private turn = 0;
  private speed = 0;
  private loudness = 0;

  constructor(grit: number, rate: number) {
    this.grit = grit;
    this.rate = rate;
    this.drive = 1 + grit * 5;
    this.level = USUAL_LEVEL / Math.tanh(USUAL_LEVEL * this.drive);
  }

  run(sample: number): number {
    const { grit } = this;
    this.turn -= this.speed;
    if (this.turn <= 0) {
      // No two rattles take as long.
      this.turn = 1;
      this.speed = (22 + Math.random() * 24) / this.rate;
    }
    this.loudness += (Math.abs(sample) - this.loudness) * 0.004;
    const breath = (Math.random() * 2 - 1) * this.loudness * grit;
    const rattled = (sample + breath) * (1 - grit * 0.75 * (1 - this.turn));
    return Math.tanh(rattled * this.drive) * this.level;
  }
}

const semitones = (n: number) => 2 ** (n / 12);
const decibels = (n: number) => 10 ** (n / 20);

/**
 * Makes the samples of somebody saying `text`, at the rate of the letters. Null if
 * there is nothing in it to say.
 */
export function speak(
  letters: Letters,
  text: string,
  voice: Tweak,
): Float32Array<ArrayBuffer> | null {
  const { rate } = letters;
  const pace = Math.max(1 + (voice.length ?? 0), 0.3) * SPOKEN_SECONDS;
  let spoken = read(text);
  if (lengthOf(spoken) * pace > MOST_SECONDS) spoken = read(shorten(text));
  if (!spoken.length) return null;

  const seconds = lengthOf(spoken) * pace;
  const out = new Float32Array(
    Math.ceil(Math.min(seconds, MOST_SECONDS) * rate),
  );
  const speed = semitones(voice.pitch ?? 0);
  const level = decibels(voice.level ?? 0);
  const grit = Math.min(Math.max(voice.grit ?? 0, 0), 1);
  const throat = grit ? new Throat(grit, rate) : null;
  const fadeIn = IN_SECONDS * rate;
  const fadeOut = OUT_SECONDS * rate;

  let at = 0;
  for (let i = 0; i < spoken.length && at < out.length;) {
    const { letter, length } = spoken[i]!;
    const samples = length * pace * rate;
    if (letter === null) {
      at += samples;
      i++;
      continue;
    }
    // The same letter again is the same one, but held.
    let count = 1;
    while (spoken[i + count]?.letter === letter) count++;
    const recording = letters.recordingOf(letter);
    const loop = count > 1 ? letters.loopOf(letter) : null;
    const gain = letters.gainOf(letter);
    const start = Math.round(at);
    const end = Math.round(at + samples * count);
    let position = 0;
    for (let n = 0; n < end - start && start + n < out.length; n++) {
      // From one letter of a held one to the next, there is no step.
      const along = n / samples;
      const now = spoken[i + Math.min(Math.floor(along), count - 1)]!;
      const next = spoken[i + Math.min(Math.floor(along) + 1, count - 1)]!;
      const part = along % 1;
      const pitch = now.pitch + (next.pitch - now.pitch) * part;
      const louder = now.level + (next.level - now.level) * part;

      let sample = sampleAt(recording, position);
      if (loop) {
        const fade = loop.length / 2;
        const into = position - (loop.end - fade);
        if (into > 0) {
          const before = sampleAt(recording, position - loop.length);
          sample += (before - sample) * (into / fade);
        }
      }
      const edge = Math.min(n / fadeIn, (end - start - n) / fadeOut, 1);
      sample *= gain * decibels(louder);
      out[start + n] = (throat ? throat.run(sample) : sample) * edge * level;

      position += speed * semitones(pitch);
      if (loop && position >= loop.end) position -= loop.length;
    }
    at += samples * count;
    i += count;
  }

  if (seconds > MOST_SECONDS) {
    const trail = TRAIL_SECONDS * rate;
    for (let i = 1; i <= trail; i++) out[out.length - i]! *= (i - 1) / trail;
  }
  return withinOne(out);
}

/** Between two samples there is a straight line, and after the last there is nothing. */
function sampleAt(samples: Float32Array, position: number): number {
  const index = Math.floor(position);
  const before = samples[index] ?? 0;
  const after = samples[index + 1] ?? 0;
  return before + (after - before) * (position - index);
}

function withinOne(samples: Float32Array<ArrayBuffer>) {
  let peak = 1;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak > 1) for (let i = 0; i < samples.length; i++) samples[i]! /= peak;
  return samples;
}
