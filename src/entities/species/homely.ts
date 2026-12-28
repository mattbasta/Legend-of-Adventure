import { EntityType } from "../../types.ts";
import { Peaceful } from "../components/dispositions/peaceful.ts";
import { Person, type PersonTraits } from "../person.ts";
import type { EntityHost } from "../types.ts";

const HOMELY: PersonTraits = {
  health: 75,
  size: [1, 1],
  speed: 0.00075,
  proto: "avatar",
  image: ["homely1", "homely2", "homely3", "old_woman1", "old_woman2"],
  nametag: [
    "Carl",
    "Bob",
    "Jordan",
    "Little Timmy",
    "Little Tammy",
    "Sips",
    "Bilbo",
    "Kip",
    "Tina",
    "Grandma",
  ],
  hurtParticle: "bloodspatter",
  // `homely.js` mixed in no disposition at all, so the original stood there
  // and took it. The design gives it the same nerves as any other villager.
  disposition: new Peaceful(),
};

/** An ordinary villager, found pottering about in houses and shops. */
export class Homely extends Person {
  override get type(): EntityType {
    return EntityType.homely;
  }

  protected override getTraits(): PersonTraits {
    return HOMELY;
  }

  constructor(host: EntityHost) {
    super(host);
    this.schedule(() => this.behavior.wander(), 100);
  }
}
