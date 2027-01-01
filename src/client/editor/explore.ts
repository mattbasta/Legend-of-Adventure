import {
  type Layer,
  type Patch,
  parsePatch,
  SETTING_NAMES,
  SETTINGS,
  settingOf,
  WAVES,
} from "../synth/patch.ts";
import { fromPosition, toPosition } from "./scale.ts";

/** How far a nudge moves a slider at most, as a part of its length. */
const NUDGE = 0.06;

const between = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(options: readonly T[]): T =>
  options[Math.floor(Math.random() * options.length)]!;
const maybe = (odds: number) => Math.random() < odds;

/** Within the limits, rounded to what the sliders can show, and no defaults. */
function tidy({ layers, vary }: Patch): Patch {
  const rounded = layers.map((layer) => {
    const copy: Layer = { wave: layer.wave };
    for (const name of SETTING_NAMES) {
      const position = toPosition(SETTINGS[name], settingOf(layer, name));
      copy[name] = fromPosition(SETTINGS[name], position);
    }
    return copy;
  });
  return parsePatch({ layers: rounded, ...(vary && { vary }) }, "sound");
}

/** Moves everything that a sound sets a little, and leaves the rest alone. */
export function nudge({ layers, vary }: Patch): Patch {
  const moved = layers.map((layer) => {
    const copy = { ...layer };
    for (const name of SETTING_NAMES) {
      const value = layer[name];
      if (value === undefined || name === "times") continue;
      const setting = SETTINGS[name];
      const position = toPosition(setting, value) + between(-NUDGE, NUDGE);
      copy[name] = fromPosition(setting, Math.min(Math.max(position, 0), 1));
    }
    return copy;
  });
  return tidy({ layers: moved, ...(vary && { vary }) });
}

/** Anything at all. Most of it is awful. */
function anything(): Patch {
  const layers = Array.from({ length: pick([1, 1, 2]) }, (): Layer => {
    const layer: Layer = { wave: pick(WAVES) };
    for (const name of SETTING_NAMES) {
      if (name === "at" || name === "level" || maybe(0.5)) continue;
      layer[name] = fromPosition(SETTINGS[name], Math.random());
    }
    // Long ones are tedious to go through.
    layer.attack = between(0.001, 0.1);
    layer.hold = between(0, 0.2);
    layer.decay = between(0.03, 0.5);
    layer.times = maybe(0.8) ? 1 : pick([2, 3, 4]);
    return layer;
  });
  return { layers, vary: { pitch: 1, length: 0.1 } };
}

/** Places to start from. Each is a little different every time. */
const STARTS: Record<string, () => Patch> = {
  Pickup: () => ({
    layers: [
      {
        wave: pick(["square", "triangle"]),
        level: 0.3,
        hold: between(0.02, 0.08),
        decay: between(0.1, 0.3),
        pitch: between(440, 1000),
        jump: pick([4, 5, 7, 12]),
        jumpAt: between(0.04, 0.09),
        width: between(0.2, 0.5),
      },
    ],
    vary: { pitch: 0.5 },
  }),
  Click: () => ({
    layers: [
      {
        wave: pick(["triangle", "square"]),
        level: 0.35,
        decay: between(0.03, 0.08),
        pitch: between(400, 1400),
        slide: between(-6, 6),
      },
    ],
    vary: { pitch: 0.3 },
  }),
  Whoosh: () => ({
    layers: [
      {
        wave: "noise",
        level: 0.6,
        attack: between(0.05, 0.15),
        decay: between(0.1, 0.35),
        pitch: 12_000,
        low: between(300, 1200),
        lowSlide: between(-1, 3),
        resonance: between(0.5, 0.85),
        high: 200,
      },
    ],
    vary: { length: 0.15, bright: 0.4 },
  }),
  Hit: () => ({
    layers: [
      {
        wave: pick(["square", "saw", "triangle"]),
        level: 0.5,
        decay: between(0.08, 0.2),
        pitch: between(120, 400),
        slide: between(-24, -8),
        grit: between(0, 0.5),
      },
      {
        wave: "noise",
        level: 0.5,
        decay: between(0.03, 0.12),
        pitch: between(2000, 9000),
        low: between(1000, 5000),
      },
    ],
    vary: { pitch: 2, length: 0.1, bright: 0.3 },
  }),
  Smash: () => ({
    layers: [
      {
        wave: "noise",
        level: 0.8,
        hold: 0.03,
        punch: 0.6,
        decay: between(0.2, 0.6),
        pitch: between(3000, 12_000),
        low: between(1500, 6000),
        lowSlide: between(-3, 0),
      },
      {
        wave: "noise",
        level: 0.35,
        at: 0.09,
        decay: 0.05,
        times: pick([3, 4, 5, 6]),
        every: between(0.04, 0.1),
        pitch: between(2000, 6000),
        low: between(1000, 4000),
        resonance: 0.6,
      },
    ],
    vary: { pitch: 2, length: 0.12, bright: 0.3 },
  }),
  Crunch: () => ({
    layers: [
      {
        wave: "noise",
        level: 0.7,
        attack: 0.004,
        hold: 0.02,
        punch: 0.5,
        decay: between(0.05, 0.12),
        times: pick([2, 3]),
        every: between(0.15, 0.25),
        pitch: between(2000, 5000),
        slide: between(-14, 0),
        low: between(1800, 5000),
        lowSlide: -1.5,
        resonance: between(0.3, 0.7),
      },
    ],
    vary: { pitch: 1.5, length: 0.1, bright: 0.3 },
  }),
  Creak: () => ({
    layers: [
      {
        wave: "saw",
        level: 0.4,
        attack: 0.04,
        hold: between(0.1, 0.4),
        decay: between(0.1, 0.3),
        pitch: between(60, 140),
        slide: between(-6, 12),
        wobble: between(1, 4),
        wobbleRate: between(10, 25),
        low: between(600, 1500),
        resonance: 0.8,
        high: 200,
      },
    ],
    vary: { pitch: 2, length: 0.15 },
  }),
  Bubble: () => ({
    layers: [
      {
        wave: "sine",
        level: 0.7,
        attack: 0.01,
        decay: between(0.05, 0.12),
        times: pick([1, 2, 3, 4]),
        every: between(0.1, 0.2),
        pitch: between(180, 900),
        slide: between(8, 24),
      },
    ],
    vary: { pitch: 2, length: 0.1 },
  }),
  Magic: () => ({
    layers: [
      {
        wave: "triangle",
        level: 0.4,
        attack: 0.05,
        hold: 0.1,
        decay: between(0.4, 1),
        pitch: between(200, 700),
        slide: between(5, 19),
        wobble: between(0.2, 1.5),
        wobbleRate: between(5, 14),
      },
      {
        wave: "sine",
        level: 0.3,
        at: 0.08,
        attack: 0.05,
        decay: between(0.4, 1),
        pitch: between(400, 1400),
        slide: between(5, 19),
      },
    ],
    vary: { pitch: 1, length: 0.1 },
  }),
  Voice: () => ({
    layers: [
      {
        wave: "saw",
        level: 0.8,
        attack: between(0.01, 0.1),
        hold: between(0.05, 0.4),
        decay: between(0.1, 0.4),
        pitch: between(120, 400),
        slide: between(-9, 5),
        wobble: between(0, 1),
        wobbleRate: between(5, 12),
        mouth: 1,
        vowel: between(0, 4),
        vowelSlide: between(-2, 2),
        throat: between(0.7, 1.1),
      },
    ],
    vary: { pitch: 2, length: 0.15, bright: 0.15 },
  }),
  Growl: () => ({
    layers: [
      {
        wave: "saw",
        level: 0.8,
        attack: between(0.03, 0.25),
        hold: between(0.1, 0.5),
        decay: between(0.2, 0.7),
        pitch: between(70, 130),
        slide: between(-8, 2),
        wobble: between(1, 3),
        wobbleRate: between(20, 35),
        mouth: 1,
        vowel: between(0.5, 2.5),
        vowelSlide: between(-1, 1.5),
        throat: between(1.1, 1.6),
        grit: between(0.1, 0.4),
      },
    ],
    vary: { pitch: 2, length: 0.15, bright: 0.2 },
  }),
  Anything: anything,
};

export const START_NAMES = Object.keys(STARTS);

export const startFrom = (name: string): Patch => tidy(STARTS[name]!());

/** A plain beep, for when there is one more layer to add. */
export const newLayer = (): Layer => ({ wave: "triangle" });
