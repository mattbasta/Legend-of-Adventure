import { EntityType, everyoneBut } from "../../types.ts";
import { Animal } from "../animal.ts";
import { Hostile } from "../components/dispositions/hostile.ts";
import { FANGS } from "../constants.ts";
import type { EntityHost, SpeciesTraits } from "../types.ts";

const MIN_HOWL_MS = 15_000;
const MAX_HOWL_MS = 30_000;
/** How long it stands still to howl before drifting off again. */
const HOWL_PAUSE_MS = 4_000;

const WOLF: SpeciesTraits = {
  health: 40,
  size: [1, 1],
  speed: 0.003,
  proto: "animal",
  looks: { image: "wolf", names: "Big Bad Wolf" },
  hurtParticle: "bloodspatter",
  hurtSound: "wolf_hurt",
  weapon: FANGS,
  // Enough for the odd accident.
  packLeeway: 0.25,
  // Wolves do not go after each other, but they do hit back: two of them
  // hunting the same sheep may still end up in a fight, though not for long.
  disposition: new Hostile(everyoneBut(new Set([EntityType.wolf]))),
  grudgeMs: 5_000,
  fleesBelow: 0.3,
};

export class Wolf extends Animal {
  override get type(): EntityType {
    return EntityType.wolf;
  }

  protected override getTraits(): SpeciesTraits {
    return WOLF;
  }

  constructor(host: EntityHost) {
    super(host);
    this.scheduleHowl();
    // The original wandered immediately; under a tick-based scheduler the
    // next tick is the earliest equivalent, and it keeps construction free
    // of side effects.
    this.schedule(() => this.behavior.wander(), 0);
  }

  /** Always drops meat, unlike the sheep's coin flip. */
  protected override drops(): readonly string[] {
    return ["f5"];
  }

  private scheduleHowl(): void {
    this.schedule(
      () => {
        // A wolf mid-hunt does not stop to howl.
        if (this.behavior.current.kind === "chasing") {
          this.scheduleHowl();
          return;
        }

        this.behavior.pause(HOWL_PAUSE_MS);
        this.sound("wolf_howl");
        this.schedule(() => this.scheduleHowl(), HOWL_PAUSE_MS);
      },
      this.rng.uniform() * (MAX_HOWL_MS - MIN_HOWL_MS) + MIN_HOWL_MS,
    );
  }
}
