import type { EntityId, Sighting } from "../../types.ts";
import { chasing, type Reaction } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/** Minds its own business until provoked, then fights back. */
export class Neutral extends Disposition {
  override readonly watchful: boolean = false;

  override regards(_ref: Sighting): Reaction | null {
    return null;
  }

  override threatened(attacker: EntityId): Reaction | null {
    return chasing(attacker);
  }
}
