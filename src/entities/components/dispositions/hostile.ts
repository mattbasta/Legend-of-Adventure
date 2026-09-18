import type { EntityId, Faction, Sighting } from "../../types.ts";
import { chasing, type Mood } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/**
 * Attacks anything it sees, and chases whatever hurts it.
 *
 * `faction` is the only filter, and it filters *targeting* only: an allied
 * blow still lands, so two zombies swinging at the same player can start a
 * fight with each other.
 */
export class Hostile extends Disposition {
  override readonly attacksOnSight = true;

  private readonly faction: Faction | null;

  constructor(faction: Faction | null = null) {
    super();
    this.faction = faction;
  }

  override targets(ref: Sighting): boolean {
    return this.faction === null || ref.faction !== this.faction;
  }

  override threatened(attacker: EntityId): Mood | null {
    return chasing(attacker);
  }
}
