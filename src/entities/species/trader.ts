import { VOICES } from "../../shared/voices.ts";
import { EntityType } from "../../types.ts";
import { Peaceful } from "../components/dispositions/peaceful.ts";
import { Person, type PersonTraits } from "../person.ts";
import type { EntityHost } from "../types.ts";

const TRADER: PersonTraits = {
  health: 200,
  size: [1, 1],
  speed: 0.004,
  proto: "avatar",
  // `trader.js` asked for "npc", after the file. The client knows that picture
  // as "trader", and cannot draw an entity whose image it has no name for.
  looks: {
    image: "trader",
    names: ["Trader Tom", "Trader Bob", "Trader Alfred", "Trader Joe"],
    voice: VOICES.man,
  },
  hurtParticle: "bloodspatter",
  disposition: new Peaceful(),
};

/**
 * A trader in name only: `trader.js` never gave it anything to trade.
 *
 * `trader.js` also sent a puff of blue particles every time it chose a
 * direction. That was the only thing its pathing override added, and looks
 * like debugging that was left in, so it is gone.
 */
export class Trader extends Person {
  override get type(): EntityType {
    return EntityType.trader;
  }

  protected override getTraits(): PersonTraits {
    return TRADER;
  }

  constructor(host: EntityHost) {
    super(host);
    this.schedule(() => this.behavior.wander(), 100);
  }
}
