import type { SoundArg } from "../../shared/worldSounds.ts";
import {
  addTweaks,
  type Patch,
  tweakBy,
  type Tweak,
  wordsOf,
} from "./patch.ts";
import { chance, render } from "./render.ts";
import { type Letters, speak } from "./speech.ts";

/** What a sound comes of. */
export interface Cause {
  args?: { [arg in SoundArg]?: number };
  /** That of whoever makes it, if they have one. */
  voice?: Tweak | null;
  /** Anything else about it, such as what is on a foot. */
  tweak?: Tweak;
}

/**
 * Makes the samples of a sound, different every time. What has words is said, as
 * long as there are a voice and the `letters` to say it with.
 */
export function perform(
  patch: Patch,
  { args = {}, voice = null, tweak: more = {} }: Cause,
  letters: Letters | null,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const tweak = addTweaks(chance(patch.vary), tweakBy(patch, args), more);
  const words = wordsOf(patch);
  const word = words[Math.floor(Math.random() * words.length)];
  const spoken =
    word !== undefined && voice && letters
      ? speak(letters, word, addTweaks(voice, tweak))
      : null;
  return spoken ?? render(patch, tweak, sampleRate);
}
