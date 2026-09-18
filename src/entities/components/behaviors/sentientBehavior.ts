import { absurd, nearestTo } from "../../../util.ts";
import { ENTITY_VISION } from "../../constants.ts";
import type { Sentient } from "../../sentient.ts";
import type {
  AttackEvent,
  EntityId,
  Point,
  RegionView,
  Sighting,
  Sourced,
} from "../../types.ts";
import { IDLE, type Mood, wandering } from "../mood.ts";
import { BaseBehavior } from "./baseBehavior.ts";

const FLEE_DISTANCE = 15;
const HURT_DISTANCE = 1;

/** How long a drift lasts, and how long the pause between drifts is. */
const WANDER_MIN_MS = 1_000;
const WANDER_SPAN_MS = 3_000;
const REST_MIN_MS = 1_000;
const REST_SPAN_MS = 2_000;

/**
 * Wander, chase, flee — the state machine `sentient.js` implemented, with
 * disposition as a collaborator rather than a mixin.
 */
export class SentientBehavior extends BaseBehavior {
  declare protected readonly self: Sentient;

  private mood: Mood = IDLE;

  constructor(self: Sentient) {
    super(self);
  }

  get current(): Mood {
    return this.mood;
  }

  override decide(_now: number, view: RegionView): void {
    this.reconcile(view);
    this.lookForTrouble(view);

    switch (this.mood.kind) {
      case "idle":
        this.self.movement.stop();
        return;
      case "wandering":
        this.keepWandering();
        return;
      case "chasing":
        this.pursue(this.mood.target, view);
        return;
      case "fleeing":
        this.retreat(view);
        return;
      default:
        absurd(this.mood);
    }
  }

  override threatened(events: readonly AttackEvent[]): void {
    const landed = events.filter((event) => this.self.hitsMe(event));
    const worst = nearestTo(this.self, landed);
    if (!worst) {
      return;
    }
    const mood = this.self.disposition.threatened(worst.source);
    if (!mood) {
      return;
    }
    // Being hit displaces whatever we were attending to.
    this.self.attention.focus(worst.source);
    this.mood = mood;
  }

  override forget(eid: EntityId): void {
    this.self.attention.forget(eid);
    switch (this.mood.kind) {
      case "idle":
      case "wandering":
        return;
      case "chasing":
        if (this.mood.target === eid) {
          this.mood = IDLE;
        }
        return;
      case "fleeing":
        if (this.self.attention.idle) {
          this.mood = IDLE;
        }
        return;
      default:
        absurd(this.mood);
    }
  }

  /**
   * Narrows a batch to the events worth reacting to. When nothing has our
   * attention we adopt the nearest source, so a room full of chatter produces
   * one conversation rather than N.
   */
  filterAttention<E extends Sourced & Point>(
    events: readonly E[],
  ): readonly E[] {
    if (events.length === 0) {
      return events;
    }
    if (this.self.attention.idle) {
      const nearest = nearestTo(this.self, events);
      if (nearest) {
        this.self.attention.focus(nearest.source);
      }
    }
    return this.self.attention.filter(events);
  }

  /**
   * Start drifting. Species kick this off once; from then on it sustains
   * itself, alternating drift and rest the way `sentient.js` did.
   */
  wander(): void {
    if (this.mood.kind !== "idle") {
      return;
    }
    const step = this.self.pathing.wander(this.self.pathingContext);
    if (!step) {
      // Boxed in for the moment. Try again rather than idling forever, which
      // is what the original did by dropping the schedule here.
      this.restThenWander();
      return;
    }
    this.mood = wandering(step);
    this.self.movement.start(step[0], step[1]);
    this.self.schedule(
      () => this.stopWandering(),
      WANDER_MIN_MS + this.self.rng.uniform() * WANDER_SPAN_MS,
    );
  }

  stopWandering(): void {
    // Queue the next drift regardless: if something more urgent has taken
    // over, `wander` no-ops until we are idle again.
    this.restThenWander();
    if (this.mood.kind !== "wandering") {
      return;
    }
    this.mood = IDLE;
    this.self.movement.stop();
  }

  private restThenWander(): void {
    this.self.schedule(
      () => this.wander(),
      REST_MIN_MS + this.self.rng.uniform() * REST_SPAN_MS,
    );
  }

  /** Drop attention on anything no longer in view. */
  private reconcile(view: RegionView): void {
    for (const eid of [...this.self.attention.focused]) {
      if (!view.find(eid)) {
        this.forget(eid);
      }
    }
  }

  private lookForTrouble(view: RegionView): void {
    if (!this.self.disposition.attacksOnSight) {
      return;
    }
    if (this.mood.kind === "chasing") {
      return;
    }
    const prey = this.spot(view);
    if (!prey) {
      return;
    }
    this.self.attention.focus(prey.eid);
    this.mood = { kind: "chasing", target: prey.eid };
  }

  private spot(view: RegionView): Sighting | undefined {
    const seen = this.self.look(view, ENTITY_VISION);
    return seen.find((ref) => this.self.disposition.targets(ref));
  }

  private keepWandering(): void {
    if (this.mood.kind !== "wandering") {
      return;
    }
    if (
      this.self.pathing.stepIsOpen(this.self.pathingContext, this.mood.step)
    ) {
      return;
    }
    const step = this.self.pathing.wander(this.self.pathingContext);
    if (!step) {
      this.mood = IDLE;
      this.self.movement.stop();
      return;
    }
    this.mood = wandering(step);
    this.self.movement.start(step[0], step[1]);
  }

  private pursue(target: EntityId, view: RegionView): void {
    const seen = view.find(target);
    if (!seen || seen.distance > FLEE_DISTANCE) {
      this.forget(target);
      return;
    }

    if (seen.distance <= HURT_DISTANCE) {
      this.self.movement.stop();
      this.self.attack(seen);
      return;
    }

    const step = this.self.pathing.toward(this.self.pathingContext, seen);
    if (!step) {
      this.self.movement.stop();
      return;
    }
    this.self.movement.start(step[0], step[1]);
  }

  private retreat(view: RegionView): void {
    const threats: Point[] = [];
    for (const eid of this.self.attention.focused) {
      const seen = view.find(eid);
      if (seen && seen.distance < FLEE_DISTANCE) {
        threats.push(seen);
      } else {
        this.forget(eid);
      }
    }

    if (threats.length === 0) {
      this.mood = IDLE;
      this.self.movement.stop();
      return;
    }

    const step = this.self.pathing.away(this.self.pathingContext, threats);
    if (!step) {
      this.self.movement.stop();
      return;
    }
    this.self.movement.start(step[0], step[1]);
  }
}
