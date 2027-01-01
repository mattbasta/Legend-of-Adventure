import { VOICES } from "../../shared/voices.ts";
import { EntityType, everyoneBut, UNDEAD_TYPES } from "../../types.ts";
import { pickOne } from "../../util.ts";
import { Hostile } from "../components/dispositions/hostile.ts";
import { CLAWS } from "../constants.ts";
import { Faction, type EntityHost, type SpeciesTraits } from "../types.ts";
import { Undead } from "../undead.ts";

const MIN_SILENCE_MS = 5_000;
const MAX_SILENCE_MS = 8_000;

/** Letters that are written more than once are drawn out when they are spoken. */
const LINES = [
  "Braainsss...",
  "Come closer...",
  "Sooo hungryyy...",
  "Join usss...",
  "Just one biiite...",
  "Nooo, don't ruuun...",
] as const;

const ZOMBIE: SpeciesTraits = {
  health: 75,
  size: [1, 1],
  speed: 0.005,
  proto: "avatar",
  looks: { image: "zombie", voice: VOICES.zombie },
  faction: Faction.undead,
  // `zombiesquish` instead of blood. In the otto port this needed a `wasHurt`
  // override that declined to call `sup()`; here it is one field.
  hurtParticle: "zombiesquish",
  hurtSound: "zombie_hurt",
  weapon: CLAWS,
  strikeSound: "zombie_attack",
  // They stand closer together than wolves, and have accidents enough as it is.
  packLeeway: 0,
  // A zombie caught by another zombie's swing still takes it, and swings back,
  // but it does not dwell on it. Nor does it know when it is beaten.
  disposition: new Hostile(everyoneBut(UNDEAD_TYPES)),
  grudgeMs: 2_500,
};

export class Zombie extends Undead {
  override get type(): EntityType {
    return EntityType.zombie;
  }

  protected override getTraits(): SpeciesTraits {
    return ZOMBIE;
  }

  constructor(host: EntityHost) {
    super(host);
    this.scheduleLine();
    this.schedule(() => this.behavior.wander(), 0);
  }

  /**
   * In the Python original zombies groaned, both in the chat and as a sound, and
   * the otto port dropped the text. Now they have lines, and since clients speak
   * those, what they say is the sound.
   */
  private scheduleLine(): void {
    this.schedule(
      () => {
        this.speech.say(pickOne(LINES, this.rng));
        this.scheduleLine();
      },
      this.rng.uniform() * (MAX_SILENCE_MS - MIN_SILENCE_MS) + MIN_SILENCE_MS,
    );
  }
}
