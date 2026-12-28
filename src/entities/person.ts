import { pickOne } from "../util.ts";
import type { Pathing } from "./components/pathing/pathing.ts";
import { AStarPathing } from "./components/pathing/aStarPathing.ts";
import { ConversationalSpeech } from "./components/speech/conversationalSpeech.ts";
import { Sentient } from "./sentient.ts";
import type { EntityHost, HeardEvent, SpeciesTraits } from "./types.ts";

/** How long a person waits between remarks. */
const MIN_CHATTER_MS = 4_000;
const CHATTER_SPAN_MS = 10_000;

/**
 * The stock small talk from `npc.js`, which every townsperson drew from.
 *
 * Species-specific lines go in `phrases` instead; this is only the default.
 */
const TOWN_TALK = [
  "Goodness gracious, look at the clouds!",
  "Where are you from, partner?",
  "This place stinks.",
  "I'm late for a board meeting!",
  "Where did I leave my khakis?",
  "No more questions.",
  "Don't you have somewhere to be?",
  "Look at this mess!",
  "Big money, big women, big fun.",
  "Get out of here, geodude",
] as const;

/**
 * Traits only people have.
 *
 * Extending the record rather than piling optional fields onto the shared one
 * keeps `SpeciesTraits` meaning "what every animat needs". A kind that adds
 * data adds a type for it and narrows the slot, exactly as `Sentient` narrows
 * `behavior`.
 */
export interface PersonTraits extends SpeciesTraits {
  /** People are always humanoid to the client. */
  readonly proto: "avatar";
  /**
   * Idle chatter. Omit it for the stock town talk; an empty list is how a
   * species opts out of small talk entirely, which is what the soldier's
   * `silent` hook did.
   */
  readonly phrases?: readonly string[];
}

/**
 * A townsperson.
 *
 * Two things distinguish people from the other sentients. They hold up both
 * ends of a conversation, so they get `ConversationalSpeech` where the undead
 * get the output half only. And they path with A* rather than the vector
 * field, which is what `npc.js` did by swapping `getDirectionToBestTile` for
 * `pathToBestTile` whenever it was not merely wandering — a soldier walks
 * around a building instead of pressing into it.
 */
export abstract class Person extends Sentient {
  /** Narrowed: every person's traits carry the person-only fields. */
  declare readonly traits: PersonTraits;

  readonly speech = new ConversationalSpeech(this);

  /**
   * A random half of the species' lines, drawn once at spawn.
   *
   * `npc.js` did this so a town would not recite the same script in unison,
   * and allowed the draw to come up empty — a person with nothing to say
   * simply says nothing, which is a third of the reason towns are not
   * unbearable.
   */
  private readonly repertoire: readonly string[];

  constructor(host: EntityHost) {
    super(host);
    this.repertoire = (this.traits.phrases ?? TOWN_TALK).filter(
      () => this.rng.uniform() < 0.5,
    );
    if (this.repertoire.length > 0) {
      this.scheduleChatter();
    }
  }

  protected override createPathing(): Pathing {
    return new AStarPathing();
  }

  /**
   * Hearing is where Attention earns its keep: a room of six people is
   * thirty-six potential replies a tick, and this narrows each person's to
   * the one conversation they are actually in.
   */
  protected override onHeard(events: readonly HeardEvent[]): void {
    this.speech.hear(this.behavior.filterAttention(events));
  }

  private scheduleChatter(): void {
    this.schedule(
      () => {
        this.speech.say(pickOne(this.repertoire, this.rng));
        this.scheduleChatter();
      },
      MIN_CHATTER_MS + this.rng.uniform() * CHATTER_SPAN_MS,
    );
  }
}
