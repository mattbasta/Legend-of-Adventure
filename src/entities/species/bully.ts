import { VOICES } from "../../shared/voices.ts";
import { EntityType } from "../../types.ts";
import { ChildBehavior } from "../components/behaviors/childBehavior.ts";
import { Bullying } from "../components/dispositions/bullying.ts";
import { TICKLING_FINGERS } from "../constants.ts";
import { type PersonTraits } from "../person.ts";
import type { EntityHost } from "../types.ts";
import { Child } from "./child.ts";

const BULLY: PersonTraits = {
  health: 100,
  size: [1, 1],
  speed: 0.0035,
  proto: "avatar",
  looks: {
    image: "bully",
    names: "Timmy the Bully",
    voice: VOICES.bully,
  },
  hurtParticle: "bloodspatter",
  // It means no real harm. `bully.js` chased children but never struck one, so
  // what it does on catching one is tickle: the child minds, the soldiers don't.
  weapon: TICKLING_FINGERS,
  // Slower than the child it chases, so it only catches one that is cornered.
  disposition: new Bullying(EntityType.child),
};

export class Bully extends Child {
  override get type(): EntityType {
    return EntityType.bully;
  }

  protected override getTraits(): PersonTraits {
    return BULLY;
  }

  protected override createBehavior(): ChildBehavior {
    return new ChildBehavior(this);
  }

  constructor(host: EntityHost) {
    super(host);
    this.schedule(() => this.behavior.wander(), 100);
  }
}
