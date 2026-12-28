import { Speech } from "./components/speech/speech.ts";
import { Sentient } from "./sentient.ts";

/**
 * Things that shamble. Humanoid to the client (`proto: "avatar"`) but not
 * people: they get output-only Speech, because a zombie groans on a timer
 * without hearing a word of what anyone says back.
 *
 * They do not choose each other as targets (see `UNDEAD_TYPES`), but can still
 * hurt each other, since damage always lands.
 */
export abstract class Undead extends Sentient {
  readonly speech = new Speech(this);
}
