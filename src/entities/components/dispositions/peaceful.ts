import type { EntityId } from "../../types.ts";
import { FLEEING, type Mood } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/** Runs from whatever hurts it and never starts anything. */
export class Peaceful extends Disposition {
  override readonly attacksOnSight = false;

  override targets(): boolean {
    return false;
  }

  override threatened(_attacker: EntityId): Mood | null {
    return FLEEING;
  }
}
