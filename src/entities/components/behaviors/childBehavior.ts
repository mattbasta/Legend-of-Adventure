import type { Child } from "../../species/child.ts";
import type { AttackEvent, Point } from "../../types.ts";
import { SentientBehavior } from "./sentientBehavior.ts";

/** How far from the square a child will drift before heading back. */
const NERVOUS_DISTANCE = 20;

/**
 * A child's nerve, which is the only thing it has that other people do not.
 *
 * Worth a subclass rather than a trait because it is a rule, not a number:
 * "head home past a threshold" is code that happens to mention 20. A leash
 * radius in `PersonTraits` would have to be read by something anyway, and
 * that something is this.
 *
 * Parity note: `stagePathElements` staged the attractor alongside whatever
 * else was staged, so the original was pulled homeward while fleeing too.
 * Here the pull only applies to wandering, because `Pathing.away` takes
 * repellers and nothing else. See docs/entity-system.md.
 */
export class ChildBehavior extends SentientBehavior {
  declare protected readonly self: Child;

  protected override wanderTarget(): Point | null {
    const home = this.self.home;
    // Per-axis rather than radial, matching the original: the leash is a box
    // around the square, not a circle.
    const settled =
      Math.abs(this.self.x - home.x) <= NERVOUS_DISTANCE &&
      Math.abs(this.self.y - home.y) <= NERVOUS_DISTANCE;
    return settled ? null : home;
  }

  override threatened(events: readonly AttackEvent[]): void {
    this.fleeAll(events);
  }
}
