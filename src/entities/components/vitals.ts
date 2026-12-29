import { clamp } from "../../util.ts";
import type { Blow } from "../types.ts";

/**
 * Health for things that are alive.
 *
 * Damage is unconditional and there is no override point: dispositions decide
 * who an entity *targets*, never what hurts it. That is what lets two wolves
 * chasing the same sheep clip each other and start a fight.
 *
 * Props deliberately do not have this. A chest has never had hit points — it
 * reacts to a blow inside its hitbox and removes itself.
 */
export class Vitals {
  readonly max: number;
  private current: number;

  /** Set by cheats, for now; nothing else should touch it. */
  invulnerable = false;

  constructor(max: number, initial: number = max) {
    this.max = max;
    this.current = clamp(initial, 0, max);
  }

  get health(): number {
    return this.current;
  }

  /** What is left of our health, from 0 to 1. */
  get share(): number {
    return this.current / this.max;
  }

  // Every mutation clamps, so these can be exact comparisons.
  get dead(): boolean {
    return this.current === 0;
  }

  get full(): boolean {
    return this.current === this.max;
  }

  /** Returns the damage actually taken. */
  apply(blow: Blow): number {
    if (this.invulnerable) {
      return 0;
    }
    const before = this.current;
    this.current = clamp(this.current - blow.damage, 0, this.max);
    return before - this.current;
  }

  heal(amount: number): void {
    this.current = clamp(this.current + amount, 0, this.max);
  }

  restore(): void {
    this.current = this.max;
  }
}
