import type { EntityId, Sighting } from "../../types.ts";
import type { Reaction } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/**
 * Never reacts to anything. The player's disposition: it takes damage like
 * anything else, but nothing here ever decides anything on its behalf.
 */
export class Inert extends Disposition {
  override readonly watchful: boolean = false;

  override regards(_ref: Sighting): Reaction | null {
    return null;
  }

  override threatened(_attacker: EntityId): Reaction | null {
    return null;
  }
}
