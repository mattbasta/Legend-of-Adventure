import { VOICES } from "../../shared/voices.ts";
import { EntityType } from "../../types.ts";
import { ChildBehavior } from "../components/behaviors/childBehavior.ts";
import { Skittish } from "../components/dispositions/skittish.ts";
import { Person, type PersonTraits } from "../person.ts";
import type { EntityHost, Point } from "../types.ts";

const CHILD: PersonTraits = {
  health: 100,
  size: [1, 1],
  speed: 0.004,
  proto: "avatar",
  // The first two traits drawn per-instance rather than fixed. Resolving them
  // once at spawn is the point: `describe()` runs on every movement frame, so
  // anything rolled there would change sprite mid-stride.
  looks: [
    {
      image: "child1",
      names: ["Elton", "Sam", "Little Billy"],
      voice: VOICES.child,
    },
    { image: "child2", names: ["Susie", "Mavis"], voice: VOICES.child },
  ],
  hurtParticle: "bloodspatter",
  disposition: new Skittish(EntityType.bully),
};

export class Child extends Person {
  /** Narrowed to match, so the homesickness is reachable from the species. */
  declare readonly behavior: ChildBehavior;

  override get type(): EntityType {
    return EntityType.child;
  }

  protected override getTraits(): PersonTraits {
    return CHILD;
  }

  protected override createBehavior(): ChildBehavior {
    return new ChildBehavior(this);
  }

  constructor(host: EntityHost) {
    super(host);
    this.schedule(() => this.behavior.wander(), 100);
  }

  /**
   * The middle of the region, which for the town a child spawns in is the
   * square. Children do not stray far from it.
   */
  get home(): Point {
    return { x: this.host.width / 2, y: this.host.height / 2 };
  }
}
