import type { EntityId, Faction, Sighting } from "../../types.ts";
import { chasing, type Reaction } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/**
 * Attacks anything it sees, and chases whatever hurts it.
 *
 * `faction` is the only filter, and it filters *targeting* only: an allied
 * blow still lands, so two zombies swinging at the same player can start a
 * fight with each other.
 */
export class Hostile extends Disposition {
  override readonly watchful: boolean = true;

  private readonly faction: Faction | null;

  constructor(faction: Faction | null = null) {
    super();
    this.faction = faction;
  }

  override regards(ref: Sighting): Reaction | null {
    if (this.faction !== null && ref.faction === this.faction) {
      return null;
    }
    return chasing(ref.eid);
  }

  override threatened(attacker: EntityId): Reaction | null {
    return chasing(attacker);
  }
}
