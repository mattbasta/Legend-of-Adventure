import { clamp } from "../../util.ts";
import type { Axis, Point, Step } from "../types.ts";

export interface MovementBounds {
  readonly width: number;
  readonly height: number;
}

/**
 * Position integration for anything that moves under its own power.
 *
 * The component is pure state and arithmetic: it never broadcasts. Instead it
 * raises a dirty flag that the owning Animat clears once per tick, which both
 * keeps the data flowing one way and collapses several start/stop calls in a
 * single tick into one outbound frame.
 */
export class WalkingMovement {
  speed: number;
  velX: Axis = 0;
  velY: Axis = 0;
  /** Facing, which persists after velocity returns to zero. */
  dirX: Axis = 0;
  dirY: Axis = 1;

  private lastIntegration: number | null = null;
  private changed = false;

  constructor(speed: number) {
    this.speed = speed;
  }

  get moving(): boolean {
    return this.velX !== 0 || this.velY !== 0;
  }

  start(dx: Axis, dy: Axis): void {
    if (dx === this.velX && dy === this.velY) {
      return;
    }
    this.velX = dx;
    this.velY = dy;
    this.dirX = dx;
    this.dirY = dy;
    this.changed = true;
  }

  stop(): void {
    if (!this.moving) {
      return;
    }
    this.velX = 0;
    this.velY = 0;
    this.changed = true;
  }

  /** True once per change; the caller is expected to broadcast. */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /**
   * Discards the elapsed time that has not been integrated yet, so the next
   * `integrate` starts from `now`. Used after a teleport, or by anything
   * whose position is set externally rather than travelled — otherwise the
   * jump would be counted as movement.
   */
  discardElapsed(now: number): void {
    this.lastIntegration = now;
  }

  /**
   * Adopts a course somebody else decided on and already told everyone about,
   * so unlike `start` and `stop` there is nothing left to broadcast.
   */
  adopt([velX, velY]: Step, [dirX, dirY]: Step): void {
    this.velX = velX;
    this.velY = velY;
    this.dirX = dirX;
    this.dirY = dirY;
  }

  /**
   * Advances `from` by however long has passed, clamped to where creatures may
   * walk. Returns the new position; the caller owns where it actually lives.
   */
  integrate(now: number, from: Point, bounds: MovementBounds): Point {
    const to = this.travel(now, from);
    if (to === from) {
      return from;
    }
    return {
      x: clamp(to.x, 1, bounds.width - 2),
      y: clamp(to.y, 2, bounds.height - 1),
    };
  }

  /** The same, for anyone who may go right up to the edge of the level. */
  travel(now: number, from: Point): Point {
    const since = this.lastIntegration;
    this.lastIntegration = now;
    if (since === null || !this.moving) {
      return from;
    }

    const delta = now - since;
    let vx: number = this.velX;
    let vy: number = this.velY;
    if (vx && vy) {
      vx *= Math.SQRT1_2;
      vy *= Math.SQRT1_2;
    }

    return {
      x: from.x + vx * this.speed * delta,
      y: from.y + vy * this.speed * delta,
    };
  }
}
