import type { EntityId } from "../../types.ts";
import { chasing, type Mood } from "../mood.ts";
import { Disposition } from "./disposition.ts";

/** Minds its own business until provoked, then fights back. */
export class Neutral extends Disposition {
  override readonly attacksOnSight = false;

  override targets(): boolean {
    return false;
  }

  override threatened(attacker: EntityId): Mood | null {
    return chasing(attacker);
  }
}
