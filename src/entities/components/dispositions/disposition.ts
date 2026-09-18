import type { EntityId, Sighting } from "../../types.ts";
import type { Mood } from "../mood.ts";

/**
 * How an entity feels about other entities.
 *
 * A small polymorphic hierarchy of its own, deliberately separate from the
 * entity tree — which is what lets the bully be "peaceful when hurt, but
 * hunts children" without any diamond. Returning a `Mood` rather than a
 * string keeps the transition exhaustively checkable at the one place that
 * consumes it.
 */
export abstract class Disposition {
  /** Picks a fight without being provoked. */
  abstract readonly attacksOnSight: boolean;

  /** Whether a sighting is a legitimate target at all. */
  abstract targets(ref: Sighting): boolean;

  /** The mood to adopt on being hurt, or null to carry on regardless. */
  abstract threatened(attacker: EntityId): Mood | null;
}
