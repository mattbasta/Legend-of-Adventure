import * as audio from "./audio.ts";
// animalese.wav from animalese.js, © Josh Simmons, under CC BY 4.0, which we
// encoded as Opus. It is inside the bundle, so there is nothing to fetch.
import recordings from "./letters.ogg";
import { Letters } from "./synth/speech.ts";

/** What all speech is made of, or null in a browser that cannot decode it. */
export async function loadLetters(): Promise<Letters | null> {
  try {
    return new Letters(await audio.decode(recordings), audio.SAMPLE_RATE);
  } catch (err) {
    console.warn("This browser cannot play the voices, so nobody talks.", err);
    return null;
  }
}
