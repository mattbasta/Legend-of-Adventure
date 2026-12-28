import type { Animat } from "../../animat.ts";
import type { AttackEvent, EntityId, RegionView } from "../../types.ts";

/**
 * What an entity does with its turn.
 *
 * Lives on Animat rather than Sentient, because "moves under its own power"
 * and "decides things" are different questions — a drifting projectile has a
 * behavior with no perception at all. Sentient narrows the slot to
 * SentientBehavior and inherits all the plumbing unchanged.
 *
 * Nothing here reaches outward through callbacks or events: `decide` runs
 * once per tick after the entity's event handlers, reads the world through a
 * RegionView, and acts through the entity's other components.
 */
export abstract class BaseBehavior {
  protected readonly self: Animat;

  constructor(self: Animat) {
    this.self = self;
  }

  /** Runs last in the tick, with all event state already settled. */
  abstract decide(now: number, view: RegionView): void;

  /** Blows were struck nearby; `self.hitsMe` says which of them landed. */
  threatened(_events: readonly AttackEvent[]): void {}

  /** An entity we may have been tracking left or died. */
  forget(_eid: EntityId): void {}
}
