import type { EntityType } from "../../../types.ts";
import type { Sighting } from "../../types.ts";
import { chasing, type Reaction } from "../mood.ts";
import { Peaceful } from "./peaceful.ts";

/**
 * Peaceful, but picks on one particular kind of thing.
 *
 * What makes this bullying rather than hostility is the half it does *not*
 * override: `threatened` still returns FLEEING, so the moment something
 * fights back it runs. It hunts by type rather than by faction because the
 * quarry is one specific species, not everyone outside a group.
 */
export class Bullying extends Peaceful {
  override readonly watchful = true;

  private readonly prey: EntityType;

  constructor(prey: EntityType) {
    super();
    this.prey = prey;
  }

  override regards(ref: Sighting): Reaction | null {
    return ref.type === this.prey ? chasing(ref.eid) : null;
  }
}
