import { clamp, pickOne } from "../../../util.ts";
import type { Axis, Point, Step } from "../../types.ts";
import { Pathing, type PathingContext } from "./pathing.ts";

/**
 * The eight neighbours, row by row. The order is only visible through the
 * random pick, but it is the order the phase-4 field staged them in, so the
 * same seed makes the same choices.
 */
const STEPS: readonly Step[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

const sameStep = (a: Step, b: Step): boolean => a[0] === b[0] && a[1] === b[1];

/**
 * Buckets the angle from one point to another into one of the eight steps.
 *
 * The thresholds are the Go original's integer divisions (45/2 is 22, not
 * 22.5). The odd one out, 11, is its `45/2/2`: headings lean south sooner
 * than they lean north. Kept so that decisions match.
 */
export function directionTo(from: Point, to: Point): Step {
  const angle = Math.atan2(to.y - from.y, to.x - from.x) * (-180 / Math.PI);

  let dx: Axis = 0;
  if (Math.abs(angle) > 90 + 22) {
    dx = -1;
  } else if (Math.abs(angle) < 90 - 22) {
    dx = 1;
  }

  let dy: Axis = 0;
  if (angle > 22 && angle < 180 - 22) {
    dy = -1;
  } else if (angle < -11 && angle > -180 + 22) {
    dy = 1;
  }

  return [dx, dy];
}

/** Whether we would still fit after moving one whole tile along `step`. */
export function canStep(self: PathingContext, [dx, dy]: Step): boolean {
  return self.hitmap.fits(
    self.at.x + dx,
    self.at.y + dy,
    self.width,
    self.height,
  );
}

/**
 * Attractor/repeller vector field over the walkable neighbours.
 *
 * Sums every repeller, so fleeing several threats at once already works here
 * — it is only A* that struggles with multiple things to avoid.
 *
 * It looks one tile ahead and remembers nothing, so it presses into a wall
 * that stands between it and its goal. That is what animals do.
 */
export class VectorFieldPathing extends Pathing {
  override toward(self: PathingContext, target: Point): Step | null {
    if (self.at.x === target.x && self.at.y === target.y) {
      return null;
    }
    return this.bestStep(self, [target], []);
  }

  override away(self: PathingContext, threats: readonly Point[]): Step | null {
    return this.bestStep(self, [], threats);
  }

  override wander(self: PathingContext): Step | null {
    return this.bestStep(self, [], []);
  }

  override stepIsOpen(self: PathingContext, step: Step): boolean {
    return canStep(self, step);
  }

  private bestStep(
    self: PathingContext,
    attractors: readonly Point[],
    repellers: readonly Point[],
  ): Step | null {
    const open = STEPS.filter((step) => canStep(self, step));
    if (open.length === 0) {
      return null;
    }

    const pulls = attractors.map((point) => directionTo(self.at, point));
    const pushes = repellers.map((point) => directionTo(self.at, point));

    // Never step at a threat, unless every way out leads past one.
    const safe = open.filter(
      (step) => !pushes.some((push) => sameStep(step, push)),
    );
    const candidates = safe.length > 0 ? safe : open;
    if (candidates.length === 1) {
      return candidates[0]!;
    }

    let x = 0;
    let y = 0;
    for (const [dx, dy] of pulls) {
      x += dx;
      y += dy;
    }
    for (const [dx, dy] of pushes) {
      x -= dx;
      y -= dy;
    }
    const heading: Step = [clamp(x, -1, 1) as Axis, clamp(y, -1, 1) as Axis];

    // With no preference, or a preference we cannot act on, any open step
    // will do. This is also the whole of wandering.
    return (
      candidates.find((step) => sameStep(step, heading)) ??
      pickOne<Step>(candidates, self.rng)
    );
  }
}
