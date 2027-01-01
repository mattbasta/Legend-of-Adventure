import type { Echo } from "./places.ts";

/**
 * How the player hears, which is to the ears what `effects.ts` is to the eyes. All
 * of it but the echo is numbers for the same few nodes in `mixer.ts`, so that going
 * from one to another is a glide.
 */
export interface Hearing {
  /** How loud everything is, from 0 to 1. */
  level: number;
  /** What is above or below this is lost, in hertz. */
  low: number;
  high: number;
  /** How much more there is of what is high, in decibels. */
  bright: number;
  /** How loud a second copy is, a moment later, from 0 to 1. */
  double: number;
  /** On top of the one of the place. */
  echo: Echo | null;
  /** How far the pitch goes up and down, in semitones. */
  wobble: number;
  /** How loud the music is, from 0 to 1. */
  music: number;
  /** How much further away things can be heard: 2 is twice as far. */
  reach: number;
  isBackwards: boolean;
}

export const CLEAR: Hearing = {
  level: 1,
  low: 20_000,
  high: 10,
  bright: 0,
  double: 0,
  echo: null,
  wobble: 0,
  music: 1,
  reach: 1,
  isBackwards: false,
};

const EFFECTS = {
  /** As upside down as the screen. */
  flip: { wobble: 0.8, isBackwards: true },
  /** With nothing to see, there is more to hear. */
  blindness: { reach: 1.6, bright: 3, music: 0.3 },
  /** As if from the far end of a large, empty hall. */
  drained: {
    level: 0.6,
    high: 450,
    low: 3500,
    music: 0.6,
    echo: { seconds: 1.5, delay: 0.03, low: 4000, level: 0.6 },
  },
  invincible: { bright: 6, double: 0.6 },
} satisfies { [effect: string]: Partial<Hearing> };

export type HeardEffect = keyof typeof EFFECTS;
export const HEARD_EFFECTS = Object.keys(EFFECTS) as HeardEffect[];

const isHeard = (effect: string): effect is HeardEffect =>
  Object.hasOwn(EFFECTS, effect);

/** Below this, the hearts shake, and the player hears their own. */
export const LOW_HEALTH = 30;
/** What is lost at that point, and what is when there is no health left. */
const MUFFLED = { from: 4000, to: 800, level: 0.85 };

/** What an effect does to the ears, and how little health there is left. */
export function hearingWith(effect: string | null, health: number): Hearing {
  const hearing: Hearing = {
    ...CLEAR,
    ...(effect !== null && isHeard(effect) && EFFECTS[effect]),
  };
  if (health >= LOW_HEALTH) return hearing;
  const { from, to, level } = MUFFLED;
  const low = to * (from / to) ** (Math.max(health, 0) / LOW_HEALTH);
  return {
    ...hearing,
    low: Math.min(hearing.low, low),
    level: hearing.level * level,
  };
}
