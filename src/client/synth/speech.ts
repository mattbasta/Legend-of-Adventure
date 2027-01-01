import { clamp } from "../../shared/clamp.ts";
import { Filter } from "./filter.ts";
import type { Tweak } from "./patch.ts";

/**
 * Turns text into babble, the way Animal Crossing does: a short recording for each
 * letter, one running into the next.
 */

/** How long the recordings are, which are of A to Z, one after another. */ const LETTER_SECONDS = 0.15;
const A = "a".codePointAt(0)!;

/** How long a letter is spoken for, more or less. */
const SPOKEN_SECONDS = 0.052;
/**
 * Most recorded consonants are syllables, such as "buh". If those are as long as the
 * vowels, every letter is a syllable of its own.
 */
const VOWEL_LENGTH = 1.3;
const CONSONANT_LENGTH = 0.7;
/** How long a letter goes on under whatever comes after it. */
const SMEAR = 0.6;
const WORD_PAUSE = 0.6;
const PHRASE_PAUSE = 2.2;

/** Nobody goes on for longer than this. */
const MOST_SECONDS = 2.5;
/** Of somebody who is cut off there. */
const TRAIL_SECONDS = 0.25;
/** At the start of what does not fade in, which would click otherwise. */
const IN_SECONDS = 0.003;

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
/** Of all speech, in decibels, next to the other sounds. */
const LOUDNESS = -5;

const VOWELS = "aeiou";
/** These start at once, and cannot be held. */
const STOPS = "bcdgkpqt";

/**
 * Letters that are only air. There is next to nothing of them in the recordings, so
 * they are made of noise around a `pitch`, in hertz. `seconds` is how soon one is over.
 */
interface Hiss {
  pitch: number;
  width: number;
  level: number;
  seconds?: number;
}
const HISSES: { [letter: string]: Hiss } = {
  f: { pitch: 4500, width: 1.6, level: 0.07 },
  h: { pitch: 1500, width: 1.2, level: 0.2 },
  s: { pitch: 6500, width: 0.6, level: 0.17 },
  t: { pitch: 4200, width: 1.2, level: 0.4, seconds: 0.012 },
};
/** How much higher or lower they are for somebody with another voice. */
const HISS_SHIFT = 0.35;

/** Where the spelling is too far from how it sounds, or makes too much of a letter. */
const SPELLINGS: readonly [RegExp, string][] = [
  [/x/gi, "ks"],
  [/ck/gi, "k"],
  [/ph/gi, "f"],
  [/c(?=[eiy])/gi, "s"],
  // As in "where", "this" and "much".
  [/(?<=[bcdgkpqrstw])h/gi, ""],
  // As in "getting", but there is more to hear of an "ss".
  [/([bcdgkpqt])\1+/gi, "$1"],
];

/** What to say for any letter that is not in the alphabet, in no real order. */
const STAND_INS = "abedigolumonakitesu";

/** A letter or, without one, a pause. */
interface Spoken {
  letter: string | null;
  /** As a part of SPOKEN_SECONDS. */
  length: number;
  /** In semitones and decibels, on top of the voice. */
  pitch: number;
  level: number;
}

const isLetter = (char: string) => /[\p{L}\p{N}]/u.test(char);
/** Of a capital that is shouted, and not only the first of a word. */
const isCapital = (char = "") => /\p{Lu}/u.test(char);

function letterOf(char: string): string {
  const lower = char.toLowerCase();
  return /^[a-z]$/.test(lower)
    ? lower
    : STAND_INS[lower.codePointAt(0)! % STAND_INS.length]!;
}

/** Spells a text more like it sounds. What is in capitals stays so. */
const respell = (text: string) =>
  SPELLINGS.reduce(
    (spelled, [from, to]) =>
      spelled.replace(from, (match, letter?: string | number) => {
        const sound =
          typeof letter === "string" ? to.replace("$1", letter) : to;
        return isCapital(match[0]) ? sound.toUpperCase() : sound;
      }),
    text,
  );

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

  const sentences = respell(
    text
      .normalize("NFD")
      // Accents.
      .replace(/\p{M}/gu, ""),
  ).match(/[^.!?…\n]+[.!?…\n]*/gu);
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
        const letter = letterOf(char);
        spoken.push({
          letter,
          length: VOWELS.includes(letter) ? VOWEL_LENGTH : CONSONANT_LENGTH,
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

/** The recording of a letter, and what was found out about it. */
interface Recording {
  samples: Float32Array;
  /** Where it can be heard from. */
  start: number;
  gain: number;
}

const levelOf = (samples: Float32Array) =>
  Math.sqrt(
    samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length,
  );

function study(samples: Float32Array, rate: number, letter: string): Recording {
  const block = Math.round(0.005 * rate);
  const levels = Array.from(
    { length: Math.floor(samples.length / block) },
    (_, i) => levelOf(samples.subarray(i * block, (i + 1) * block)),
  );
  const most = Math.max(...levels);
  const start = levels.findIndex((level) => level >= most * 0.08) * block;
  const heard = (VOWELS.includes(letter) ? 0.07 : 0.04) * rate;
  const level = levelOf(samples.subarray(start, start + heard)) + 1e-6;
  return {
    samples,
    start,
    gain: Math.min((USUAL_LEVEL / level) ** EVENNESS, MOST_GAIN),
  };
}

/** The recordings of A to Z. */
export class Letters {
  /** Of the recordings, and of what is made of them. */
  readonly rate: number;
  private readonly samples: Float32Array;
  private readonly recordings = new Map<string, Recording>();
  private readonly loops = new Map<string, Loop>();

  constructor(samples: Float32Array, rate: number) {
    this.samples = samples;
    this.rate = rate;
  }

  recordingOf(letter: string): Recording {
    let recording = this.recordings.get(letter);
    if (!recording) {
      const length = Math.floor(LETTER_SECONDS * this.rate);
      const start = (letter.codePointAt(0)! - A) * length;
      const samples = this.samples.subarray(start, start + length);
      recording = study(samples, this.rate, letter);
      this.recordings.set(letter, recording);
    }
    return recording;
  }

  /** Apart from the rest, because it takes a while and few letters need it. */
  loopOf(letter: string): Loop {
    let loop = this.loops.get(letter);
    if (!loop) {
      loop = findLoop(this.recordingOf(letter).samples, this.rate);
      this.loops.set(letter, loop);
    }
    return loop;
  }
}

/** Gives the next sample of a letter, which is `higher` than it was recorded. */
type Source = (higher: number) => number;

/** With a `loop` it goes on for as long as it has to. */
function recorded(
  { samples, start, gain }: Recording,
  loop: Loop | null,
): Source {
  let position = start;
  return (higher) => {
    let sample = sampleAt(samples, position);
    if (loop) {
      const fade = loop.length / 2;
      const into = position - (loop.end - fade);
      if (into > 0) {
        const before = sampleAt(samples, position - loop.length);
        sample += (before - sample) * (into / fade);
      }
    }
    position += higher;
    if (loop && position >= loop.end) position -= loop.length;
    return sample * gain;
  };
}

function hissed(hiss: Hiss, higher: number, rate: number): Source {
  const filter = new Filter();
  filter.tune((hiss.pitch * higher) / rate, hiss.width);
  const fading = hiss.seconds ? Math.exp(-1 / (hiss.seconds * rate)) : 1;
  let level = hiss.level * hiss.width;
  return () => {
    filter.run(Math.random() * 2 - 1);
    level *= fading;
    return filter.band * level;
  };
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

/** Goes from one value to the next in a straight line, for each of `length` samples. */
function glide(points: { at: number; value: number }[], length: number) {
  const values = new Float32Array(length);
  let next = 0;
  for (let i = 0; i < length; i++) {
    while (next < points.length && points[next]!.at <= i) next++;
    const to = points[Math.min(next, points.length - 1)]!;
    const from = points[Math.max(next - 1, 0)]!;
    const part = to.at > from.at ? (i - from.at) / (to.at - from.at) : 0;
    values[i] = from.value + (to.value - from.value) * part;
  }
  return values;
}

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

  const smear = Math.round(SMEAR * pace * rate);
  const most = MOST_SECONDS * rate;
  const wanted = lengthOf(spoken) * pace * rate + smear;
  const out = new Float32Array(Math.ceil(Math.min(wanted, most)));

  let at = 0;
  const timed = spoken.map((each) => {
    const start = at;
    at += each.length * pace * rate;
    return { ...each, start: Math.round(start), end: Math.round(at) };
  });
  const sung = timed.filter(({ letter }) => letter !== null);
  const bends = glide(
    sung.map(({ start, pitch }) => ({ at: start, value: pitch })),
    out.length,
  );
  const swells = glide(
    sung.map(({ start, level }) => ({ at: start, value: level })),
    out.length,
  );

  const pitch = voice.pitch ?? 0;
  const speed = semitones(pitch);
  for (let i = 0; i < timed.length && timed[i]!.start < out.length; i++) {
    const { letter, start } = timed[i]!;
    if (letter === null) continue;
    const isAfterAnother = i > 0 && timed[i - 1]!.letter !== null;
    // The same letter again is the same one, but held.
    const isRepeated = timed[i + 1]?.letter === letter;
    while (timed[i + 1]?.letter === letter) i++;
    const { end } = timed[i]!;

    const isVowel = VOWELS.includes(letter);
    const isStop = STOPS.includes(letter);
    const hiss = HISSES[letter];
    const next = hiss
      ? hissed(hiss, semitones(pitch * HISS_SHIFT), rate)
      : recorded(
          letters.recordingOf(letter),
          isVowel || isRepeated ? letters.loopOf(letter) : null,
        );

    const fadeIn = isAfterAnother && !isStop ? smear : IN_SECONDS * rate;
    const last = Math.min(end + smear, out.length);
    for (let n = start; n < last; n++) {
      // These two add up to the same loudness wherever one letter takes over.
      const edge =
        Math.sin((Math.PI / 2) * Math.min((n - start) / fadeIn, 1)) *
        Math.cos((Math.PI / 2) * Math.max((n - end) / smear, 0));
      const higher = speed * semitones(bends[n]!);
      out[n]! += next(higher) * edge * decibels(swells[n]!);
    }
  }

  const grit = clamp(voice.grit ?? 0, 0, 1);
  const throat = grit ? new Throat(grit, rate) : null;
  const level = decibels((voice.level ?? 0) + LOUDNESS);
  for (let i = 0; i < out.length; i++) {
    out[i] = (throat ? throat.run(out[i]!) : out[i]!) * level;
  }

  if (wanted > most) {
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
