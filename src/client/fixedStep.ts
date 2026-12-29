/** What to do about the time that passed since the last frame. */
export interface Advance {
  /** How many steps to run now. */
  steps: number;
  /** Time that will get no steps, because there was too much of it. */
  skippedMs: number;
}

/**
 * Turns frames, which come as often as the display likes, into steps of a
 * fixed length. What is left over after the last whole step is kept for the
 * next frame, so the steps add up to the time that really passed.
 *
 * Frames stop altogether in a hidden tab. No more than `maxCatchUpMs` is made
 * up for afterwards; the rest is reported as skipped.
 */
export class FixedStep {
  private readonly stepMs: number;
  private readonly maxCatchUpMs: number;
  private last: number;
  private owedMs = 0;

  constructor(stepMs: number, maxCatchUpMs: number, now: number) {
    this.stepMs = stepMs;
    this.maxCatchUpMs = maxCatchUpMs;
    this.last = now;
  }

  /** Starts over from `now`, owing nothing. */
  reset(now: number): void {
    this.last = now;
    this.owedMs = 0;
  }

  advance(now: number): Advance {
    // A frame's timestamp is when it began, which can be just before a reset.
    if (now > this.last) {
      this.owedMs += now - this.last;
      this.last = now;
    }

    const skippedMs = Math.max(this.owedMs - this.maxCatchUpMs, 0);
    this.owedMs -= skippedMs;

    const steps = Math.floor(this.owedMs / this.stepMs);
    this.owedMs -= steps * this.stepMs;
    return { steps, skippedMs };
  }
}
