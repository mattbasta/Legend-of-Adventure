import type { Point, Step } from "../../types.ts";

export interface PathingContext {
  readonly at: Point;
  readonly width: number;
  readonly height: number;
}

/**
 * How an entity decides which way to move.
 *
 * A real split, not a method override: `npc.js` preferred full A* while
 * animals used the vector field, so they become different components rather
 * than one intercepting the other.
 */
export abstract class Pathing {
  /** A step that closes distance on `target`, or null to stay put. */
  abstract toward(self: PathingContext, target: Point): Step | null;

  /** A step that increases distance from every threat. */
  abstract away(self: PathingContext, threats: readonly Point[]): Step | null;

  /** A step with no particular destination. */
  abstract wander(self: PathingContext): Step | null;

  /** Whether `step` is still walkable from where we are now. */
  abstract stepIsOpen(self: PathingContext, step: Step): boolean;

  /** Drops any remembered route. Called when the goal changes. */
  forget(): void {}
}
