import { nearestTo } from "../../../util.ts";
import type { Axis, Point, Step } from "../../types.ts";
import { findPath, type SearchBudget } from "./aStar.ts";
import type { PathingContext } from "./pathing.ts";
import {
  canStep,
  directionTo,
  VectorFieldPathing,
} from "./vectorFieldPathing.ts";

// The first five are the ASTAR_* block in legacy/entities/constants.go.

/** How many random routes to weigh up when fleeing. */
const FLEE_PATH_SAMPLE = 6;
/** How many dud destinations to draw before settling for fewer. */
const RANDOM_MAX_TRIES = 25;
/** Destinations come from a box this wide, centred on us... */
const RANDOM_SAMPLE_DIAMETER = 30;
/** ...but not from right next to us. */
const MIN_RANDOM_SAMPLE_DIAMETER = 3;
/** Closer than this, just walk at the target. */
const NAIVE_FALLBACK_DIST = 2.5;

/**
 * How many tiles one decision may examine, across all of its searches.
 *
 * The original had no such limit: a goal behind a locked door cost a search
 * of the entire region, on every decision. This is what keeps one entity
 * from holding up the 100ms tick.
 */
const MAX_TILES_EXAMINED = 1024;

/** How far a threat may move before a route planned around it is stale. */
const FLEE_REPLAN_DIST = 2;

/**
 * How near to a waypoint counts as being in line with it, on each axis.
 *
 * Nothing lands exactly on a tile: a tick moves the quickest species 0.5
 * tiles at most. The window is twice this wide, so nobody can step clean
 * over it and then oscillate.
 */
const ALIGNED_DIST = 0.25;

/**
 * Further than this from the next waypoint, we are no longer on the route.
 *
 * The longest honest distance is 2.12: a diagonal step, begun half a tile out
 * on both axes because the route starts from the nearest whole tile.
 */
const STRAYED_DIST = 2.5;

const Purpose = { toward: "toward", away: "away" } as const;
type Purpose = (typeof Purpose)[keyof typeof Purpose];

interface Route {
  readonly purpose: Purpose;
  /** The goal's tile, or where the threat was, when this was planned. */
  readonly anchor: Point;
  readonly waypoints: readonly Point[];
  /** Index of the waypoint we are walking to. */
  next: number;
}

/**
 * The whole-tile position nearest to `point`.
 *
 * The original truncated. Rounding matters once an entity is slightly out of
 * line with a corridor: truncating 2.95 puts it on the wrong side of a wall.
 */
const tileOf = (point: Point): Point => ({
  x: Math.round(point.x),
  y: Math.round(point.y),
});

const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

const distanceBetween = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

const axisTo = (from: number, to: number): Axis => {
  if (Math.abs(to - from) <= ALIGNED_DIST) {
    return 0;
  }
  return to > from ? 1 : -1;
};

/**
 * A* over the hitmap, with a remembered route.
 *
 * What people get instead of the bare vector field: `npc.js` swapped
 * direction finding to `pathToBestTile()` whenever it was not merely
 * wandering, which is what lets a soldier walk around a building rather than
 * into it. Wandering is inherited, as it was there.
 *
 * Multi-threat avoidance is the known gap. See `away`.
 */
export class AStarPathing extends VectorFieldPathing {
  /** Set only while the last step we gave out came from it. */
  private route: Route | null = null;

  /**
   * The last search that found nothing. Asking again from the same tile would
   * find nothing again, at full price, every tick.
   */
  private deadEnd: { readonly from: Point; readonly to: Point } | null = null;

  override toward(self: PathingContext, target: Point): Step | null {
    if (distanceBetween(self.at, target) < NAIVE_FALLBACK_DIST) {
      const step = directionTo(self.at, target);
      if (this.isClear(self, step)) {
        this.route = null;
        return super.toward(self, target);
      }
      // The original pressed on regardless, into whatever was in the way.
    }

    const goal = tileOf(target);
    if (
      this.route?.purpose === Purpose.toward &&
      samePoint(this.route.anchor, goal)
    ) {
      const step = this.follow(self);
      if (step) {
        return step;
      }
    }
    this.route = null;

    const from = tileOf(self.at);
    if (
      this.deadEnd &&
      samePoint(this.deadEnd.from, from) &&
      samePoint(this.deadEnd.to, goal)
    ) {
      return null;
    }

    const waypoints = findPath(self, from, goal, {
      remaining: MAX_TILES_EXAMINED,
    });
    if (!waypoints) {
      this.deadEnd = { from, to: goal };
      return null;
    }
    this.deadEnd = null;
    return this.embark(self, Purpose.toward, goal, waypoints);
  }

  /**
   * Runs from the nearest threat only.
   *
   * TODO: a deliberate degradation. The vector field sums every threat, but
   * planning a route that maximises distance from all of them at once is a
   * much harder search, and docs/entity-system.md punts on it. An entity
   * caught between two threats may therefore run from one toward the other.
   */
  override away(self: PathingContext, threats: readonly Point[]): Step | null {
    const threat = nearestTo(self.at, threats);
    if (!threat) {
      return this.wander(self);
    }

    if (
      this.route?.purpose === Purpose.away &&
      distanceBetween(this.route.anchor, threat) < FLEE_REPLAN_DIST
    ) {
      const step = this.follow(self);
      if (step) {
        return step;
      }
    }
    this.route = null;

    const waypoints = this.planEscape(self, threat);
    const step =
      waypoints &&
      this.embark(self, Purpose.away, { x: threat.x, y: threat.y }, waypoints);
    // Nowhere to run *to* still leaves dodging, which is also what `npc.js`
    // did when it came away without a path.
    return step ?? super.away(self, [threat]);
  }

  override wander(self: PathingContext): Step | null {
    this.route = null;
    return super.wander(self);
  }

  /**
   * On a route, a step is good for as long as it is the one the route calls
   * for: this is how an entity holding a step finds out it has reached a
   * corner. The search has already checked the tiles, and checking again from
   * where we stand would fail in any corridor we are a hair out of line with.
   */
  override stepIsOpen(self: PathingContext, step: Step): boolean {
    if (!this.route) {
      return super.stepIsOpen(self, step);
    }
    const due = this.follow(self);
    return due !== null && due[0] === step[0] && due[1] === step[1];
  }

  override forget(): void {
    this.route = null;
    this.deadEnd = null;
  }

  /** Whether `step` is open, and does not squeeze past a corner. */
  private isClear(self: PathingContext, step: Step): boolean {
    const [dx, dy] = step;
    return (
      canStep(self, step) &&
      (dx === 0 ||
        dy === 0 ||
        (canStep(self, [dx, 0]) && canStep(self, [0, dy])))
    );
  }

  private embark(
    self: PathingContext,
    purpose: Purpose,
    anchor: Point,
    waypoints: readonly Point[],
  ): Step | null {
    // The first waypoint is the tile we are on, so make for the second.
    this.route = { purpose, anchor, waypoints, next: 1 };
    return this.follow(self);
  }

  /**
   * The next step along the remembered route, or null (forgetting it) if we
   * have reached the end or strayed off it.
   */
  private follow({ at }: PathingContext): Step | null {
    const { route } = this;
    if (!route) {
      return null;
    }
    for (; route.next < route.waypoints.length; route.next++) {
      const waypoint = route.waypoints[route.next]!;
      if (distanceBetween(at, waypoint) > STRAYED_DIST) {
        break;
      }
      const step: Step = [axisTo(at.x, waypoint.x), axisTo(at.y, waypoint.y)];
      const arrived = step[0] === 0 && step[1] === 0;
      if (!arrived && !this.hasPassed(at, route)) {
        return step;
      }
    }
    this.route = null;
    return null;
  }

  /** Whether we have gone by the current waypoint without touching it. */
  private hasPassed(at: Point, { waypoints, next }: Route): boolean {
    const previous = waypoints[next - 1]!;
    const waypoint = waypoints[next]!;
    const ahead =
      (waypoint.x - at.x) * (waypoint.x - previous.x) +
      (waypoint.y - at.y) * (waypoint.y - previous.y);
    return ahead <= 0;
  }

  /**
   * Picks somewhere to run to, by drawing destinations at random and keeping
   * the best route.
   */
  private planEscape(
    self: PathingContext,
    threat: Point,
  ): readonly Point[] | null {
    const budget: SearchBudget = { remaining: MAX_TILES_EXAMINED };
    const from = tileOf(self.at);
    const danger = distanceBetween(from, threat);

    let best: readonly Point[] | null = null;
    let bestScore = -Infinity;
    let found = 0;
    let duds = 0;
    while (found < FLEE_PATH_SAMPLE && duds < RANDOM_MAX_TRIES) {
      const dx = (self.rng.uniform() - 0.5) * RANDOM_SAMPLE_DIAMETER;
      const dy = (self.rng.uniform() - 0.5) * RANDOM_SAMPLE_DIAMETER;
      const to = tileOf({ x: from.x + dx, y: from.y + dy });
      const route =
        Math.abs(dx) + Math.abs(dy) >= MIN_RANDOM_SAMPLE_DIAMETER &&
        distanceBetween(to, threat) > danger
          ? findPath(self, from, to, budget)
          : null;
      if (!route) {
        duds++;
        continue;
      }
      found++;
      const score = this.scoreEscape(route, threat);
      if (score > bestScore) {
        best = route;
        bestScore = score;
      }
    }
    return best;
  }

  /**
   * How good a route is for getting away from `threat`.
   *
   * The original scored the closest approach less the length. The closest
   * approach is nearly always the first step, so that favoured the shortest
   * route, whichever way it led. Counting where the route ends up as well
   * favours the one that gains the most ground per step.
   */
  private scoreEscape(route: readonly Point[], threat: Point): number {
    let closest = Infinity;
    for (const waypoint of route.slice(1)) {
      closest = Math.min(closest, distanceBetween(waypoint, threat));
    }
    const end = route.at(-1)!;
    return closest + distanceBetween(end, threat) - route.length;
  }
}
