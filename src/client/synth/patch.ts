/**
 * What the synthesizer makes a sound from: layers of plain numbers. They are in
 * `patches.json` for the game's own sounds, and in a file of the same form for
 * those that somebody made in the editor.
 */

import { clamp } from "../../shared/clamp.ts";
import type { SoundArg } from "../../shared/worldSounds.ts";

export const WAVES = ["sine", "triangle", "square", "saw", "noise"] as const;
export type Wave = (typeof WAVES)[number];

export interface Setting {
  label: string;
  min: number;
  max: number;
  step: number;
  /** What it is if a layer does not mention it. */
  initial: number;
  unit?: string;
  /** For a slider where equal distances are equal ratios. Needs a `min` > 0. */
  log?: true;
  /** What to call its whole numbers, from 0. */
  names?: readonly string[];
}

/**
 * In the order in which the tongue moves forward, so that those in between are
 * vowels as well, and a slide from one end to the other passes through them all.
 */
export const VOWELS = ["oo", "oh", "ah", "eh", "ee"] as const;

/**
 * Everything a layer can set besides its wave. The editor has a slider for each,
 * and what is loaded from a file is kept within these limits.
 */
export const SETTINGS = {
  level: { label: "Level", min: 0, max: 1, step: 0.01, initial: 0.5 },
  at: { label: "Starts at", min: 0, max: 2, step: 0.01, initial: 0, unit: "s" },
  attack: {
    label: "Fade in",
    min: 0.001,
    max: 1,
    step: 0.001,
    initial: 0.002,
    unit: "s",
    log: true,
  },
  hold: { label: "Hold", min: 0, max: 1, step: 0.005, initial: 0, unit: "s" },
  /** How much louder the hold begins than it ends. */
  punch: { label: "Punch", min: 0, max: 1, step: 0.01, initial: 0 },
  decay: {
    label: "Fade out",
    min: 0.005,
    max: 2,
    step: 0.005,
    initial: 0.15,
    unit: "s",
    log: true,
  },
  times: { label: "Repeats", min: 1, max: 12, step: 1, initial: 1, unit: "×" },
  every: {
    label: "Repeats every",
    min: 0.02,
    max: 0.5,
    step: 0.005,
    initial: 0.15,
    unit: "s",
  },
  /**
   * How much later each repeat may come, as a part of the time between two, and
   * how much higher or lower it may be, in octaves. Different every time.
   */
  uneven: { label: "Uneven", min: 0, max: 1, step: 0.01, initial: 0 },

  /** Of noise, how often it changes: lower is coarser. */
  pitch: {
    label: "Pitch",
    min: 20,
    max: 12_000,
    step: 1,
    initial: 440,
    unit: "Hz",
    log: true,
  },
  slide: {
    label: "Slide",
    min: -48,
    max: 48,
    step: 0.5,
    initial: 0,
    unit: "st",
  },
  jump: { label: "Jump", min: -24, max: 24, step: 1, initial: 0, unit: "st" },
  jumpAt: {
    label: "Jumps after",
    min: 0,
    max: 1,
    step: 0.005,
    initial: 0.05,
    unit: "s",
  },
  wobble: {
    label: "Wobble",
    min: 0,
    max: 12,
    step: 0.1,
    initial: 0,
    unit: "st",
  },
  wobbleRate: {
    label: "Wobble rate",
    min: 0.5,
    max: 60,
    step: 0.5,
    initial: 6,
    unit: "Hz",
    log: true,
  },
  /** Only of a square wave: which part of the time it is up. */
  width: { label: "Width", min: 0.05, max: 0.95, step: 0.01, initial: 0.5 },

  /** How much of it comes out of a mouth, which is what makes it a voice. */
  mouth: { label: "Mouth", min: 0, max: 1, step: 0.01, initial: 0 },
  vowel: {
    label: "Vowel",
    min: 0,
    max: 4,
    step: 0.1,
    initial: 2,
    names: VOWELS,
  },
  vowelSlide: {
    label: "Vowel slide",
    min: -4,
    max: 4,
    step: 0.1,
    initial: 0,
  },
  /** Against that of a man. Whoever is bigger has a longer one. */
  throat: {
    label: "Throat",
    min: 0.4,
    max: 2.5,
    step: 0.05,
    initial: 1,
    unit: "×",
    log: true,
  },

  /** Off at the maximum. */
  low: {
    label: "Low-pass",
    min: 50,
    max: 16_000,
    step: 1,
    initial: 16_000,
    unit: "Hz",
    log: true,
  },
  lowSlide: {
    label: "Low-pass slide",
    min: -6,
    max: 6,
    step: 0.1,
    initial: 0,
    unit: "oct",
  },
  resonance: { label: "Resonance", min: 0, max: 0.95, step: 0.01, initial: 0 },
  /** Off at the minimum. */
  high: {
    label: "High-pass",
    min: 20,
    max: 8_000,
    step: 1,
    initial: 20,
    unit: "Hz",
    log: true,
  },
  grit: { label: "Grit", min: 0, max: 1, step: 0.01, initial: 0 },
} as const satisfies Record<string, Setting>;

export type SettingName = keyof typeof SETTINGS;
export const SETTING_NAMES = Object.keys(SETTINGS) as SettingName[];

/**
 * Something that changes how a whole sound comes out. Every number is in a unit
 * that can be added up, so several of them make one.
 */
export const TWEAKS = {
  pitch: {
    label: "Pitch",
    min: 0,
    max: 12,
    step: 0.1,
    initial: 0,
    unit: "st",
  },
  /** 0.1 is a tenth longer. */
  length: { label: "Length", min: 0, max: 0.5, step: 0.01, initial: 0 },
  /** How far the filters move. */
  bright: {
    label: "Brightness",
    min: 0,
    max: 2,
    step: 0.05,
    initial: 0,
    unit: "oct",
  },
  level: {
    label: "Level",
    min: 0,
    max: 12,
    step: 0.5,
    initial: 0,
    unit: "dB",
  },
  grit: { label: "Grit", min: 0, max: 0.5, step: 0.01, initial: 0 },
} as const satisfies Record<string, Setting>;

export type TweakName = keyof typeof TWEAKS;
export const TWEAK_NAMES = Object.keys(TWEAKS) as TweakName[];
export type Tweak = { [name in TweakName]?: number };

/** The same, for what may go down as well as up. */
export const SIGNED_TWEAKS = Object.fromEntries(
  TWEAK_NAMES.map((name) => [
    name,
    { ...TWEAKS[name], min: -TWEAKS[name].max } satisfies Setting,
  ]),
) as Record<TweakName, Setting>;

export function addTweaks(...tweaks: Tweak[]): Tweak {
  const sum: Tweak = {};
  for (const tweak of tweaks) {
    for (const name of TWEAK_NAMES) {
      const value = tweak[name];
      if (value) sum[name] = (sum[name] ?? 0) + value;
    }
  }
  return sum;
}

export type Layer = { wave: Wave } & { [name in SettingName]?: number };

export interface Patch {
  layers: Layer[];
  /**
   * Words with commas between them, one of which is said in place of the layers if
   * whoever makes the sound has a voice.
   */
  say?: string;
  /** How far chance may take it, either way, each time it plays. */
  vary?: Tweak;
  /**
   * What each argument does to it at 1, and the opposite of which it does at 0. At
   * 0.5 it does nothing.
   */
  args?: { [arg in SoundArg]?: Tweak };
}

export const MAX_LAYERS = 8;
export const MAX_WORDS_LENGTH = 200;
const ARGS = ["weight", "force"] as const satisfies readonly SoundArg[];

export const wordsOf = ({ say = "" }: Patch): string[] =>
  say
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);

/** What a patch makes of its arguments. */
export const tweakBy = (
  { args = {} }: Patch,
  values: { [arg in SoundArg]?: number },
): Tweak =>
  addTweaks(
    ...ARGS.map((arg) => {
      const by = ((values[arg] ?? 0.5) - 0.5) * 2;
      return Object.fromEntries(
        Object.entries(args[arg] ?? {}).map(([name, value]) => [
          name,
          value * by,
        ]),
      );
    }),
  );

export const settingOf = (layer: Layer, name: SettingName): number =>
  layer[name] ?? SETTINGS[name].initial;

// ----- from and to a file -------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Picks out the numbers that `settings` knows, within its limits, and leaves out
 * those that say nothing new. The rest is ignored: it may be from a later version.
 */
function parseNumbers<Name extends string>(
  value: Record<string, unknown>,
  settings: Record<Name, Setting>,
  where: string,
): { [name in Name]?: number } {
  const numbers: { [name in Name]?: number } = {};
  for (const name of Object.keys(settings) as Name[]) {
    if (!Object.hasOwn(value, name)) continue;
    const { min, max, initial } = settings[name];
    const number = value[name];
    if (typeof number !== "number" || !Number.isFinite(number)) {
      throw new Error(`${where}: "${name}" has to be a number`);
    }
    const clamped = clamp(number, min, max);
    if (clamped !== initial) numbers[name] = clamped;
  }
  return numbers;
}

/** Throws an error that says, to whoever made the file, what is wrong. */
export function parsePatch(value: unknown, name: string): Patch {
  if (!isObject(value) || !Array.isArray(value["layers"])) {
    throw new Error(`"${name}" has no layers`);
  }
  const { layers, say, vary, args } = value;
  if (layers.length < 1 || layers.length > MAX_LAYERS) {
    throw new Error(`"${name}" has to have 1 to ${MAX_LAYERS} layers`);
  }
  const patch: Patch = {
    layers: layers.map((layer: unknown, i) => {
      const where = `"${name}", layer ${i + 1}`;
      if (!isObject(layer)) throw new Error(`${where} is not a layer`);
      const wave = WAVES.find((known) => known === layer["wave"]);
      if (!wave) {
        throw new Error(`${where}: "wave" has to be ${WAVES.join(", ")}`);
      }
      return { wave, ...parseNumbers(layer, SETTINGS, where) };
    }),
  };
  if (say !== undefined) {
    if (typeof say !== "string" || say.length > MAX_WORDS_LENGTH) {
      throw new Error(
        `"${name}": "say" has to be at most ${MAX_WORDS_LENGTH} characters`,
      );
    }
    if (say.trim()) patch.say = say.trim();
  }
  if (vary !== undefined) {
    if (!isObject(vary)) throw new Error(`"${name}": "vary" is not a list`);
    const tweak = parseNumbers(vary, TWEAKS, `"${name}", vary`);
    if (Object.keys(tweak).length) patch.vary = tweak;
  }
  if (args !== undefined) {
    if (!isObject(args)) throw new Error(`"${name}": "args" is not a list`);
    for (const arg of ARGS) {
      const does = args[arg];
      if (does === undefined) continue;
      const where = `"${name}", ${arg}`;
      if (!isObject(does)) throw new Error(`${where} is not a list`);
      const tweak = parseNumbers(does, SIGNED_TWEAKS, where);
      if (Object.keys(tweak).length) {
        patch.args = { ...patch.args, [arg]: tweak };
      }
    }
  }
  return patch;
}

/**
 * Reads the sounds in a file. It need not have all of `names`, and whatever goes
 * by another name is ignored.
 */
export function parsePatches<Name extends string>(
  value: unknown,
  names: readonly Name[],
): { [name in Name]?: Patch } {
  if (!isObject(value)) throw new Error("It is not a list of sounds");
  const patches: { [name in Name]?: Patch } = {};
  for (const name of names) {
    if (Object.hasOwn(value, name))
      patches[name] = parsePatch(value[name], name);
  }
  return patches;
}

/** The text of a file of sounds, the way Prettier has it in `patches.json`. */
export const formatPatches = (patches: { [name: string]: Patch }): string =>
  `${JSON.stringify(patches, null, 2)}\n`;
