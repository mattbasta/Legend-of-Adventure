import { Speech } from "./components/speech/speech.ts";
import { Sentient } from "./sentient.ts";

/**
 * Things that shamble. Humanoid to the client (`proto: "avatar"`) but not
 * people: they get output-only Speech, because a zombie groans on a timer
 * without hearing a word of what anyone says back.
 *
 * Every undead carries `faction: "undead"` in its traits, which stops them
 * choosing each other as targets — but not from hurting each other, since
 * damage ignores factions entirely.
 */
export abstract class Undead extends Sentient {
  readonly speech = new Speech(this);
}
