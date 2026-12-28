import type { EntityType } from "../../../types.ts";
import { FLEE_DISTANCE } from "../../constants.ts";
import type { Sighting } from "../../types.ts";
import { FLEEING, type Reaction } from "../mood.ts";
import { Peaceful } from "./peaceful.ts";

/**
 * Peaceful, and additionally afraid of one particular kind of thing.
 *
 * The child's disposition, and the mirror image of `Bullying`. The pair is
 * the case that kept disposition a collaborator rather than a base class:
 * `child.js` declared itself `['npc', 'peaceful']` and then implemented
 * `seenEntity` to flee bullies, because "peaceful" and "terrified of one
 * specific thing" are not two points on a single axis.
 */
export class Skittish extends Peaceful {
  override readonly watchful = true;

  private readonly scaredOf: EntityType;

  constructor(scaredOf: EntityType) {
    super();
    this.scaredOf = scaredOf;
  }

  override regards(ref: Sighting): Reaction | null {
    if (ref.type !== this.scaredOf) {
      return null;
    }
    // The same guard `flee` applied in sentient.js. Vision reaches further
    // than flee distance, so reacting at the edge of it would only flap
    // against the matching cutoff in `retreat`.
    return ref.distance <= FLEE_DISTANCE ? FLEEING : null;
  }
}
