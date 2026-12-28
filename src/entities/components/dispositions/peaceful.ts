import type { EntityId, Sighting } from "../../types.ts";
import { FLEEING, type Reaction } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/**
 * Runs from whatever hurts it and never starts anything.
 *
 * Note the explicit `: boolean` and the declared `_ref` — without them
 * TypeScript infers `false` and a zero-argument signature, and `Skittish`
 * and `Bullying`, which are this plus a reaction on sight, fail to compile
 * against their own base.
 */
export class Peaceful extends Disposition {
  override readonly watchful: boolean = false;

  override regards(_ref: Sighting): Reaction | null {
    return null;
  }

  override threatened(_attacker: EntityId): Reaction | null {
    return FLEEING;
  }
}
