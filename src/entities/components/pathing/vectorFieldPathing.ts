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

/**
 * How much room a drift wants before it sets off in some direction.
 *
 * Walls lie along whole tiles and nobody is wider than one, so a gap is
 * either an exact fit or leaves a whole tile to move about in. In the second
 * case there is always half a tile free on one side or the other. Asking for
 * more leaves spots with no way to go, and asking for less has us forever
 * shuffling up to a wall we are nearly touching.
 */
const DRIFT_ROOM = 0.5;

/** Closer to a wall than this is up against it. */
const TOUCHING = 0.01;

/** Closer than this to a whole tile is on it, give or take the arithmetic. */
const ROUNDING_ERROR = 0.0001;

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

/** Whether we would fit after moving `tiles` along each axis of `step`. */
function hasRoom(
  { at, width, height, hitmap }: PathingContext,
  [dx, dy]: Step,
  tiles: number,
): boolean {
  return hitmap.fits(at.x + dx * tiles, at.y + dy * tiles, width, height);
}

/** Whether we would still fit after moving one whole tile along `step`. */
export function canStep(self: PathingContext, step: Step): boolean {
  return hasRoom(self, step, 1);
}

/**
 * Whether we could drift along `step`, given that we want `room` ahead of us.
 *
 * A drift may use up every bit of the space it is in, so unlike `canStep` this
 * does not insist on a whole tile. The exception is when we already overlap a
 * wall, as cutting a corner in a chase can leave us: nothing nearby fits then,
 * and looking a tile ahead is what gets us back out.
 */
function canDrift(self: PathingContext, step: Step, room: number): boolean {
  return hasRoom(self, step, hasRoom(self, [0, 0], 0) ? room : 1);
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
    const open = STEPS.filter((step) => canDrift(self, step, DRIFT_ROOM));
    return open.length > 0 ? pickOne<Step>(open, self.rng) : null;
  }

  override stepIsOpen(self: PathingContext, step: Step): boolean {
    return canDrift(self, step, TOUCHING);
  }

  /** Walls stop us, since `stepIsOpen` lets us walk right up to them. */
  override confine(
    { at, width, height, hitmap }: PathingContext,
    to: Point,
  ): Point {
    const end = hitmap.push(
      { x: at.x, y: at.y, width, height },
      to.x - at.x,
      to.y - at.y,
    );
    if (hitmap.fits(end.x, end.y, width, height)) {
      return end;
    }
    // `push` forgives an overlap too small to matter, and rounding can leave
    // one, but `fits` forgives none to the left of us. We would seem to be
    // stuck in the wall.
    const x = Math.round(end.x);
    return Math.abs(end.x - x) < ROUNDING_ERROR ? { x, y: end.y } : end;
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
    // will do.
    return (
      candidates.find((step) => sameStep(step, heading)) ??
      pickOne<Step>(candidates, self.rng)
    );
  }
}
