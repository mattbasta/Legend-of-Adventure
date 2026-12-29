import type { EntityType } from "../../../types.ts";
import type { EntityId, Sighting } from "../../types.ts";
import { chasing, type Reaction } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/**
 * Attacks the types it hunts on sight, and chases whatever hurts it.
 *
 * What it hunts limits *targeting* only: a blow from anything else still lands,
 * so two wolves closing in on the same sheep can catch each other with their
 * bites and start a fight. How long that lasts is up to `grudgeMs`.
 */
export class Hostile extends Disposition {
  override readonly watchful: boolean = true;

  private readonly hunts: ReadonlySet<EntityType>;

  constructor(hunts: ReadonlySet<EntityType>) {
    super();
    this.hunts = hunts;
  }

  override regards({ eid, type }: Sighting): Reaction | null {
    return this.hunts.has(type) ? chasing(eid) : null;
  }

  override threatened(attacker: EntityId): Reaction | null {
    return chasing(attacker);
  }
}
