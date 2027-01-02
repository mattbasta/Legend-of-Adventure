import type { Heading } from "../shared/messages.ts";

/** How far the thumb has to go before the player walks, in CSS pixels. */
const DEAD_ZONE = 14;
/** How far the knob goes with it. */
const TRAVEL = 36;
/**
 * How far past the middle between two directions the thumb has to go to change
 * over, as a part of the way from one to the next. It would flicker otherwise.
 */
const STICKINESS = 0.1;

/** Clockwise from the top. */
const DIRECTIONS: Heading[] = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
];
const STILL: Heading = [0, 0];

/** A stick that a thumb pushes. It only knows where the thumb is. */
export class Stick {
  /** From the middle of the stick to the thumb. Null if there is no thumb. */
  private thumb: { x: number; y: number } | null = null;
  /** An index in DIRECTIONS. Null is no direction at all. */
  private direction: number | null = null;
  /** Whether the thumb has to come back to the middle first. */
  private isSpent = false;

  /** Puts the thumb this far from the middle. */
  push(x: number, y: number): void {
    this.thumb = { x, y };
    if (Math.hypot(x, y) < DEAD_ZONE) {
      this.isSpent = false;
      this.direction = null;
      return;
    }
    if (this.isSpent) return;
    const turned = Math.atan2(x, -y) / (Math.PI / 4);
    if (this.direction !== null) {
      // From -4 to 4, whichever way around is shorter.
      const off = ((turned - this.direction + 12) % 8) - 4;
      if (Math.abs(off) <= 0.5 + STICKINESS) return;
    }
    this.direction = (Math.round(turned) + 8) % 8;
  }

  /** Takes the thumb away. */
  release(): void {
    this.thumb = null;
    this.direction = null;
    this.isSpent = false;
  }

  /** Stops, until the thumb is lifted or comes back to the middle. */
  letGo(): void {
    this.direction = null;
    this.isSpent = this.thumb !== null;
  }

  get heading(): Heading {
    return this.direction === null ? STILL : DIRECTIONS[this.direction]!;
  }

  /** The frame of `pad.png`: 0 is at rest, and the rest is clockwise. */
  get frame(): number {
    return this.direction === null ? 0 : this.direction + 1;
  }

  /** Where the knob is, in even pixels from the middle, as it is drawn double. */
  get knob(): { x: number; y: number } {
    const { x, y } = this.thumb ?? { x: 0, y: 0 };
    const reach = Math.min(1, TRAVEL / (Math.hypot(x, y) || 1));
    const even = (n: number) => Math.round((n * reach) / 2) * 2;
    return { x: even(x), y: even(y) };
  }
}
