import type { EntityId, Sourced } from "../types.ts";

/**
 * Who an entity is currently bothering to react to.
 *
 * This is what keeps a roomful of NPCs from all reacting to all of each
 * other: an entity handles the whole batch of events but only acts on the
 * ones from entities it is attending to. It is a set rather than a single
 * target so that fleeing two attackers at once stays expressible — the vector
 * field already sums repellers, so animals get that behaviour for free.
 */
export class Attention {
  private readonly targets = new Set<EntityId>();

  get focused(): ReadonlySet<EntityId> {
    return this.targets;
  }

  get idle(): boolean {
    return this.targets.size === 0;
  }

  /** Replaces whatever we were attending to. Being hit does this. */
  focus(eid: EntityId): void {
    this.targets.clear();
    this.targets.add(eid);
  }

  /** Adds without displacing, for accumulating threats. */
  add(eid: EntityId): void {
    this.targets.add(eid);
  }

  has(eid: EntityId): boolean {
    return this.targets.has(eid);
  }

  forget(eid: EntityId): void {
    this.targets.delete(eid);
  }

  clear(): void {
    this.targets.clear();
  }

  filter<E extends Sourced>(events: readonly E[]): readonly E[] {
    return events.filter((event) => this.targets.has(event.source));
  }
}
