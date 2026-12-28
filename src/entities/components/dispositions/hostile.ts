import { type EntityType, INANIMATE_TYPES } from "../../../types.ts";
import type { EntityId, Sighting } from "../../types.ts";
import { chasing, type Reaction } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/**
 * Attacks any living thing it sees, and chases whatever hurts it.
 *
 * `spares` lists the types it has no appetite for, its own kind above all. It
 * filters *targeting* only: a blow from one of them still lands, so two
 * wolves closing in on the same sheep can catch each other with their bites
 * and start a fight.
 */
export class Hostile extends Disposition {
  override readonly watchful: boolean = true;

  private readonly spares: ReadonlySet<EntityType>;

  constructor(spares: ReadonlySet<EntityType>) {
    super();
    this.spares = spares;
  }

  override regards({ eid, type }: Sighting): Reaction | null {
    // Filtered here rather than in the RegionView because "is this a target"
    // is policy, while the view just says what is there.
    if (INANIMATE_TYPES.has(type) || this.spares.has(type)) {
      return null;
    }
    return chasing(eid);
  }

  override threatened(attacker: EntityId): Reaction | null {
    return chasing(attacker);
  }
}
