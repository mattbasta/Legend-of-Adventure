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

  /**
   * Whether running out of health is survivable. Damage lands all the same.
   * God mode, in other words; nothing else should touch it.
   */
  immortal = false;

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
    return this.current === 0 && !this.immortal;
  }

  get full(): boolean {
    return this.current === this.max;
  }

  /** Returns the damage actually taken. */
  apply(blow: Blow): number {
    const before = this.current;
    this.set(before - blow.damage);
    return before - this.current;
  }

  heal(amount: number): void {
    this.set(this.current + amount);
  }

  /** Clamps to what is possible. The caller finds out whether that was fatal. */
  set(health: number): void {
    this.current = clamp(health, 0, this.max);
  }

  restore(): void {
    this.current = this.max;
  }
}
