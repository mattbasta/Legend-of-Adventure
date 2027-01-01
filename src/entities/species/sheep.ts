import { EntityType } from "../../types.ts";
import { Animal } from "../animal.ts";
import { Peaceful } from "../components/dispositions/peaceful.ts";
import type { EntityDescription, EntityHost, SpeciesTraits } from "../types.ts";

const MIN_BLEAT_MS = 8_000;
const MAX_BLEAT_MS = 20_000;

const SHEEP: SpeciesTraits = {
  health: 20,
  size: [1, 1],
  speed: 0.002,
  proto: "animal",
  looks: { image: "sheep", names: "Innocent Sheep" },
  hurtParticle: "bloodspatter",
  hurtSound: "sheep_hurt",
  disposition: new Peaceful(),
};

export class Sheep extends Animal {
  override get type(): EntityType {
    return EntityType.sheep;
  }

  protected override getTraits(): SpeciesTraits {
    return SHEEP;
  }

  constructor(host: EntityHost) {
    super(host);
    this.scheduleBleat();
    this.schedule(() => this.behavior.wander(), 100);
  }

  /**
   * The bounce is a client-side animation toggled by whether we are moving.
   * Adding it here is the whole of the sheep's rendering specialism.
   */
  override describe(): EntityDescription {
    return {
      ...super.describe(),
      movement: this.movement.moving ? "sheepBounce" : null,
    };
  }

  /** Half the time, a piece of meat. */
  protected override drops(): readonly string[] {
    // TODO: item codes want to be an enum rather than bare strings.
    return this.rng.uniform() < 0.5 ? [] : ["f5"];
  }

  private scheduleBleat(): void {
    this.schedule(
      () => {
        this.sound("bleat");
        this.scheduleBleat();
      },
      this.rng.uniform() * (MAX_BLEAT_MS - MIN_BLEAT_MS) + MIN_BLEAT_MS,
    );
  }
}
