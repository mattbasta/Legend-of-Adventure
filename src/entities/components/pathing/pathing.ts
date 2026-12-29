import type { RNG } from "../../../rng.ts";
import type { Hitmap } from "../../../terrain.ts";
import type { Point, Step } from "../../types.ts";

/**
 * Everything a pathing decision depends on, passed fresh on every call.
 *
 * The hitmap comes in here rather than through a component's constructor
 * because it belongs to the region, not to the entity: `Entity.host` is
 * mutable, and a component that captured a hitmap at spawn would go on
 * steering by the old region's walls after a move.
 */
export interface PathingContext {
  readonly at: Point;
  readonly width: number;
  readonly height: number;
  readonly hitmap: Hitmap;
  /** The entity's own seeded RNG, so a decision can be replayed. */
  readonly rng: RNG;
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

  /** Whether a drift along `step` can carry on from where we are now. */
  abstract stepIsOpen(self: PathingContext, step: Step): boolean;

  /**
   * Where a drift that set off from `self.at`, and would have got as far as
   * `to`, really ends up.
   */
  abstract confine(self: PathingContext, to: Point): Point;

  /** Drops any remembered route. Called when the goal changes. */
  forget(): void {}
}
