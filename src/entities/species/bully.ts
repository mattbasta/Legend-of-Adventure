import { EntityType } from "../../types.ts";
import { Bullying } from "../components/dispositions/bullying.ts";
import { Person, type PersonTraits } from "../person.ts";
import type { EntityHost } from "../types.ts";

const BULLY: PersonTraits = {
  health: 100,
  size: [1, 1],
  speed: 0.0035,
  proto: "avatar",
  image: "bully",
  nametag: "Timmy the Bully",
  hurtParticle: "bloodspatter",
  // Slower than the child it chases, which is presumably why it never
  // catches one. Left as it was.
  disposition: new Bullying(EntityType.child),
};

export class Bully extends Person {
  override get type(): EntityType {
    return EntityType.bully;
  }

  protected override getTraits(): PersonTraits {
    return BULLY;
  }

  constructor(host: EntityHost) {
    super(host);
    this.schedule(() => this.behavior.wander(), 100);
  }
}
