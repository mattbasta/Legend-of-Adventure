import type { EntityId } from "../../types.ts";
import type { Mood } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/**
 * Never reacts to anything. The player's disposition: it takes damage like
 * anything else, but nothing here ever decides anything on its behalf.
 */
export class Inert extends Disposition {
  override readonly attacksOnSight = false;

  override targets(): boolean {
    return false;
  }

  override threatened(_attacker: EntityId): Mood | null {
    return null;
  }
}
