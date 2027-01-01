import { LOW_HEALTH } from "./constants.ts";

/** Between two beats, in seconds, with no health left and when it gets low. */
const FASTEST = 0.55;
const SLOWEST = 1.1;
/** It starts out as an alarm, and ends up as something to live with. */
const QUIETER_BY = 0.1;
const QUIETEST = 0.35;

export interface HeartOptions {
  beat(level: number): void;
  /** Runs something later, unless the function that this returns is called. */
  schedule(callback: () => void, ms: number): () => void;
}

/** Beats for as long as health is low, and faster the lower it is. */
export class Heart {
  private readonly options: HeartOptions;
  private health = LOW_HEALTH;
  private beats = 0;
  private cancel: (() => void) | null = null;

  constructor(options: HeartOptions) {
    this.options = options;
  }

  setHealth(health: number): void {
    // Another blow is another reason to worry.
    if (health < this.health) this.beats = 0;
    this.health = health;
    if (health >= LOW_HEALTH) {
      this.cancel?.();
      this.cancel = null;
    } else if (!this.cancel) {
      this.beat();
    }
  }

  private beat(): void {
    this.options.beat(Math.max(1 - this.beats * QUIETER_BY, QUIETEST));
    this.beats++;
    const part = Math.max(this.health, 0) / LOW_HEALTH;
    const seconds = FASTEST + (SLOWEST - FASTEST) * part;
    this.cancel = this.options.schedule(() => this.beat(), seconds * 1000);
  }
}
