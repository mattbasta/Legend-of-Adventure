import type { Voice } from "../shared/voices.ts";
import type { EntityId } from "./types.ts";

/** How far anybody may be from the rest of their kind: semitones, and a part of the pace. */
const PITCH_SPREAD = 1.2;
const PACE_SPREAD = 0.06;

/** FNV-1a, as a number from 0 up to 1. */
function hash(text: string): number {
  let hashed = 0x811c9dc5;
  for (const char of text) {
    hashed = Math.imul(hashed ^ char.codePointAt(0)!, 0x01000193);
  }
  // The last characters have only reached the lowest bits.
  hashed = Math.imul(hashed ^ (hashed >>> 15), 0x2c1b3c6d);
  return ((hashed ^ (hashed >>> 13)) >>> 0) / 2 ** 32;
}

/** Adding 0 turns -0 into 0, which is all that JSON can say. */
const round = (value: number) => Math.round(value * 100) / 100 + 0;

/**
 * A voice of somebody's own. It comes from their eid and not from their dice,
 * which would change everything they do afterwards.
 */
export function voiceOf(
  voice: Voice,
  eid: EntityId,
  pitchSpread = PITCH_SPREAD,
): Voice {
  const within = (spread: number, salt: string) =>
    (hash(eid + salt) * 2 - 1) * spread;
  return {
    ...voice,
    pitch: round(voice.pitch + within(pitchSpread, "pitch")),
    length: round((voice.length ?? 0) + within(PACE_SPREAD, "pace")),
  };
}
