/**
 * How somebody talks, as the difference from the recorded voice, which is that of a
 * young woman. These are the same units as everything else that changes a sound.
 */
export interface Voice {
  /** In semitones. */
  pitch: number;
  /** 0.1 is a tenth slower. */
  length?: number;
  /** How hoarse, from 0 to 1. */
  grit?: number;
  /** In decibels. */
  level?: number;
}

/** The server gives them out, and the sound editor tries them on. */
export const VOICES = {
  player: { pitch: -6 },
  child: { pitch: 5, length: -0.15 },
  bully: { pitch: -4 },
  woman: { pitch: -2 },
  man: { pitch: -8 },
  soldier: { pitch: -11, length: -0.1 },
  oldWoman: { pitch: -3, length: 0.35, grit: 0.25, level: 2 },
  zombie: { pitch: -16, length: 1, grit: 0.7, level: 5 },
} as const satisfies Record<string, Voice>;
