import { VOICES } from "../../shared/voices.ts";
import { EntityType } from "../../types.ts";
import { Peaceful } from "../components/dispositions/peaceful.ts";
import { Person, type PersonTraits } from "../person.ts";
import type { EntityHost } from "../types.ts";

const GRANNIES = ["Grandma", "Tina", "Little Tammy"];

const HOMELY: PersonTraits = {
  health: 75,
  size: [1, 1],
  speed: 0.00075,
  proto: "avatar",
  looks: [
    {
      image: "homely1",
      names: ["Carl", "Jordan", "Kip", "Sips"],
      voice: VOICES.man,
    },
    {
      image: "homely2",
      names: ["Tina", "Jordan", "Little Tammy"],
      voice: VOICES.woman,
    },
    {
      image: "homely3",
      names: ["Bob", "Bilbo", "Little Timmy"],
      voice: VOICES.man,
    },
    { image: "old_woman1", names: GRANNIES, voice: VOICES.oldWoman },
    { image: "old_woman2", names: GRANNIES, voice: VOICES.oldWoman },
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
