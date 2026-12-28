import type { EntityId, Sighting } from "../../types.ts";
import type { Reaction } from "../mood.ts";

/**
 * How an entity feels about other entities.
 *
 * A small polymorphic hierarchy of its own, deliberately separate from the
 * entity tree — which is what lets the bully be "peaceful when hurt, but
 * hunts children" without any diamond. Returning a `Reaction` rather than a
 * string keeps the transition exhaustively checkable at the one place that
 * consumes it.
 *
 * Between them, `regards` and `threatened` cover everything the otto species
 * expressed with a `seenEntity` or `attacked` hook apiece. There is no
 * per-species hook at all: the behaviour asks these two questions and the
 * disposition answers them.
 */
export abstract class Disposition {
  /**
   * Whether seeing something can change this entity's mind at all.
   *
   * Pure economy, and the reason it is a flag rather than an empty `regards`:
   * most of the entities in a region are sheep, and a sheep that reacts to
   * nothing it sees has no reason to scan its surroundings every tick.
   */
  abstract readonly watchful: boolean;

  /** How seeing `ref` makes us feel, or null for indifference. */
  abstract regards(ref: Sighting): Reaction | null;

  /** The mood to adopt on being hurt, or null to carry on regardless. */
  abstract threatened(attacker: EntityId): Reaction | null;
}
