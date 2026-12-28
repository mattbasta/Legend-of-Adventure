import { EntityType } from "../../types.ts";
import { pickOne } from "../../util.ts";
import { Hostile } from "../components/dispositions/hostile.ts";
import { Faction, type EntityHost, type SpeciesTraits } from "../types.ts";
import { Undead } from "../undead.ts";

const MIN_GROAN_MS = 5_000;
const MAX_GROAN_MS = 8_000;

const GROANS = [
  "UURrrrrGGHHHH",
  "auughghhhHHHHH",
  "MMMUuuuhhhhhh",
  "BLLuuuhhrrrrrrr",
] as const;

const ZOMBIE: SpeciesTraits = {
  health: 75,
  size: [1, 1],
  speed: 0.005,
  proto: "avatar",
  image: "zombie",
  faction: Faction.undead,
  // `zombiesquish` instead of blood. In the otto port this needed a `wasHurt`
  // override that declined to call `sup()`; here it is one field.
  hurtParticle: "zombiesquish",
  // Targets anything that is not undead. Damage still ignores factions, so a
  // zombie caught by another zombie's swing takes it and swings back.
  disposition: new Hostile(Faction.undead),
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
    this.scheduleGroan();
    this.schedule(() => this.behavior.wander(), 0);
  }

  /**
   * Groaning is restored from the Python original, which had zombies both
   * `write_chat` a groan and play a sound. The otto port dropped the text.
   */
  private scheduleGroan(): void {
    this.schedule(
      () => {
        this.speech.say(pickOne(GROANS, this.rng));
        this.sound("zombie_groan");
        this.scheduleGroan();
      },
      this.rng.uniform() * (MAX_GROAN_MS - MIN_GROAN_MS) + MIN_GROAN_MS,
    );
  }
}
