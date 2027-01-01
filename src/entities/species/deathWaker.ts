import { EntityType } from "../../types.ts";
import { SummonerBehavior } from "../components/behaviors/summonerBehavior.ts";
import { Peaceful } from "../components/dispositions/peaceful.ts";
import {
  type EntityDescription,
  type EntityHost,
  Faction,
  type SpeciesTraits,
} from "../types.ts";
import { Undead } from "../undead.ts";

const MIN_GURGLE_MS = 6_000;
const MAX_GURGLE_MS = 12_000;

const DEATH_WAKER: SpeciesTraits = {
  health: 140,
  size: [1, 1],
  speed: 0.0035,
  proto: "avatar",
  looks: { image: "death_waker" },
  faction: Faction.undead,
  hurtParticle: "deathwakersquish",
  hurtSound: "death_waker_hurt",
  disposition: new Peaceful(),
};

/** Harmless in itself. It is the company it keeps. */
export class DeathWaker extends Undead {
  /** Narrowed to match, so that summoning is reachable from the species. */
  declare readonly behavior: SummonerBehavior;

  override get type(): EntityType {
    return EntityType.deathWaker;
  }

  protected override getTraits(): SpeciesTraits {
    return DEATH_WAKER;
  }

  protected override createBehavior(): SummonerBehavior {
    return new SummonerBehavior(this);
  }

  constructor(host: EntityHost) {
    super(host);
    this.schedule(() => this.behavior.wander(), 100);
    this.behavior.scheduleSummoning();
    this.scheduleGurgle();
  }

  private scheduleGurgle(): void {
    this.schedule(
      () => {
        // While it shakes it is noisy enough.
        if (!this.behavior.animation) this.sound("death_waker_gurgle");
        this.scheduleGurgle();
      },
      this.rng.uniform() * (MAX_GURGLE_MS - MIN_GURGLE_MS) + MIN_GURGLE_MS,
    );
  }

  /** Here as well as in the announcement, for whoever arrives mid-shake. */
  override describe(): EntityDescription {
    return {
      ...super.describe(),
      movement: this.behavior.animation,
    };
  }
}
