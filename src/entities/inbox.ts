import type {
  AttackEvent,
  DepartedEvent,
  EventBatch,
  HeardEvent,
} from "./types.ts";

/**
 * Per-type caps. An entity being shouted at by a crowd should hear a few of
 * them, not all of them, and a pathological broadcaster must not be able to
 * grow this without bound — that is the failure mode that bogged the Go
 * server down.
 */
const CAPS = {
  departed: 64,
  attacks: 16,
  heard: 8,
} as const;

const EMPTY: EventBatch = {
  departed: [],
  attacks: [],
  heard: [],
};

/**
 * Collects discrete events between ticks and hands them over in one batch.
 *
 * Note what is *not* here: position updates. Those are state, pulled from a
 * RegionView at tick time rather than delivered as events.
 */
export class EventInbox {
  private departed: DepartedEvent[] = [];
  private attacks: AttackEvent[] = [];
  private heard: HeardEvent[] = [];
  private pending = false;

  /** Departures dedupe: the same entity can only leave once. */
  pushDeparted(event: DepartedEvent): void {
    if (this.departed.some((seen) => seen.source === event.source)) {
      return;
    }
    this.push(this.departed, event, CAPS.departed);
  }

  /** Attacks never collapse — every one of them may do damage. */
  pushAttack(event: AttackEvent): void {
    this.push(this.attacks, event, CAPS.attacks);
  }

  pushHeard(event: HeardEvent): void {
    this.push(this.heard, event, CAPS.heard);
  }

  get empty(): boolean {
    return !this.pending;
  }

  drain(): EventBatch {
    if (!this.pending) {
      return EMPTY;
    }
    const batch: EventBatch = {
      departed: this.departed,
      attacks: this.attacks,
      heard: this.heard,
    };
    this.departed = [];
    this.attacks = [];
    this.heard = [];
    this.pending = false;
    return batch;
  }

  clear(): void {
    this.drain();
  }

  private push<E>(into: E[], event: E, cap: number): void {
    // Drop oldest rather than newest: recent events describe the world as it
    // is now.
    if (into.length >= cap) {
      into.shift();
    }
    into.push(event);
    this.pending = true;
  }
}
