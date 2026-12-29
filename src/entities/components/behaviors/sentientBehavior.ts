import { middleOf } from "../../../geometry.ts";
import { absurd, nearestTo } from "../../../util.ts";
import { FLEE_DISTANCE, HURT_DISTANCE } from "../../constants.ts";
import type { TaskId } from "../../entity.ts";
import type { Sentient } from "../../sentient.ts";
import type {
  AttackEvent,
  EntityId,
  Point,
  RegionView,
  Sighting,
  Sourced,
  Step,
} from "../../types.ts";
import { chasing, FLEEING, IDLE, type Mood, wandering } from "../mood.ts";
import { BaseBehavior } from "./baseBehavior.ts";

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
  /** When we took up with whoever we are chasing now. */
  private chasingSince = 0;
  /** What ends the current drift, or the current rest. */
  private wanderTimer: TaskId | null = null;
  /**
   * Whether the course we are on was set by a drift. Outlasts the mood by up
   * to a tick: a blow makes us flee at once, but we keep drifting until
   * `decide` picks a way to run.
   */
  private adrift = false;

  constructor(self: Sentient) {
    super(self);
  }

  get current(): Mood {
    return this.mood;
  }

  get drifting(): boolean {
    return this.adrift;
  }

  override decide(_now: number, view: RegionView): void {
    this.reconcile(view);
    this.lookForTrouble(view);
    this.act(view);
    this.adrift = this.mood.kind === "wandering";
  }

  private act(view: RegionView): void {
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
    const worst = nearestTo(middleOf(this.self), landed);
    if (!worst) {
      return;
    }
    const reaction = this.self.disposition.threatened(worst.source);
    if (!reaction) {
      return;
    }
    // Being hit displaces whatever we were attending to.
    switch (reaction.kind) {
      case "chasing":
        if (this.hasLostNerve) {
          this.fleeAll(landed);
          return;
        }
        // Only one of them can be hit back.
        this.chase(reaction.target);
        return;
      case "fleeing":
        this.fleeAll(landed);
        return;
      default:
        absurd(reaction);
    }
  }

  /**
   * How far off a quarry may be before we let it go. Also how far off one may
   * be to begin with, since a chase is reconsidered on the tick it starts.
   */
  protected get pursuitRange(): number {
    return FLEE_DISTANCE;
  }

  /** Whether we are too badly hurt to take on whoever is hurting us. */
  private get hasLostNerve(): boolean {
    const { fleesBelow = 0 } = this.self.traits;
    return this.self.vitals.share < fleesBelow;
  }

  /**
   * Whether we have been after `quarry` for long enough, given that it is not
   * something we hunt.
   */
  private isOverIt(quarry: Sighting): boolean {
    const { grudgeMs = Infinity } = this.self.traits;
    return (
      this.self.clock() - this.chasingSince >= grudgeMs &&
      this.self.disposition.regards(quarry)?.kind !== "chasing"
    );
  }

  /** Drops everything to go after one entity. */
  protected chase(eid: EntityId): void {
    // Being hit again by the same one does not start the clock over, or two
    // that keep hitting each other would go on until one lost its nerve, or
    // its life if it is the kind that never runs.
    if (this.mood.kind !== "chasing" || this.mood.target !== eid) {
      this.chasingSince = this.self.clock();
    }
    this.clearWanderTimer();
    this.self.attention.focus(eid);
    this.mood = chasing(eid);
  }

  /**
   * Runs from one more entity, along with any we are already running from:
   * the vector field sums every repeller. Whatever else had our attention was
   * not a threat, so the first one displaces it.
   */
  protected flee(eid: EntityId): void {
    if (this.mood.kind !== "fleeing") {
      this.clearWanderTimer();
      this.self.attention.clear();
      this.mood = FLEEING;
    }
    this.self.attention.add(eid);
  }

  protected fleeAll(from: readonly Sourced[]): void {
    for (const { source } of from) {
      this.flee(source);
    }
  }

  override forget(eid: EntityId): void {
    this.self.attention.forget(eid);
    switch (this.mood.kind) {
      case "idle":
      case "wandering":
        return;
      case "chasing":
        if (this.mood.target === eid) {
          this.settle();
        }
        return;
      case "fleeing":
        if (this.self.attention.idle) {
          this.settle();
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
    const step = this.nextDrift();
    if (!step) {
      // Boxed in for the moment. Try again rather than idling forever, which
      // is what the original did by dropping the schedule here.
      this.rest();
      return;
    }
    this.drift(step);
    this.setWanderTimer(
      () => this.rest(),
      WANDER_MIN_MS + this.self.rng.uniform() * WANDER_SPAN_MS,
    );
  }

  private drift(step: Step): void {
    this.mood = wandering(step);
    this.adrift = true;
    this.self.movement.start(step[0], step[1]);
  }

  /** Stands still for this long before drifting on, unless something comes up. */
  pause(ms: number): void {
    if (this.mood.kind === "wandering") {
      this.mood = IDLE;
      this.self.movement.stop();
    }
    if (this.mood.kind === "idle") {
      this.setWanderTimer(() => this.wander(), ms);
    }
  }

  /** The breather between one drift and the next. */
  private rest(): void {
    this.pause(REST_MIN_MS + this.self.rng.uniform() * REST_SPAN_MS);
  }

  /**
   * There is only ever one of these: a drift or a rest that is cut short takes
   * its timer with it, or that would go off in the middle of a later one.
   */
  private setWanderTimer(task: () => void, inMs: number): void {
    this.clearWanderTimer();
    this.wanderTimer = this.self.schedule(task, inMs);
  }

  private clearWanderTimer(): void {
    if (this.wanderTimer !== null) {
      this.self.unschedule(this.wanderTimer);
      this.wanderTimer = null;
    }
  }

  /**
   * Whatever had us worked up is over, so go back to drifting, at once, as
   * `reevaluateBehavior` did. Nothing else would: taking up the chase or the
   * flight called off whatever drift was planned.
   */
  private settle(): void {
    this.mood = IDLE;
    this.wander();
  }

  /**
   * Somewhere the entity would rather end up while drifting, or null for no
   * preference.
   *
   * The general form of `stagePathElements`: species used it to bias
   * wandering without taking it over, and this is the one thing they biased
   * it with. Overriding it is cheaper than overriding `wander`, which would
   * mean reimplementing the drift/rest cycle to change one destination.
   */
  protected wanderTarget(): Point | null {
    return null;
  }

  private nextDrift(): Step | null {
    const context = this.self.pathingContext;
    const target = this.wanderTarget();
    // A preference is only that. With no way to the target, or nowhere to
    // stand at it, drift anywhere rather than stand and wait for one.
    return (
      (target && this.self.pathing.toward(context, target)) ??
      this.self.pathing.wander(context)
    );
  }

  /** Drop attention on anything no longer in view. */
  private reconcile(view: RegionView): void {
    for (const eid of [...this.self.attention.focused]) {
      if (!view.find(eid, this.self)) {
        this.forget(eid);
      }
    }
  }

  /**
   * Look around, and let the disposition say whether anything in view is
   * worth reacting to.
   *
   * This is the whole of `seenEntity`: one scan, one question per sighting.
   * The otto species each implemented the hook themselves, which is how the
   * child ended up with a species-level `getType(id) == 'bully'` test.
   */
  private lookForTrouble(view: RegionView): void {
    if (!this.self.disposition.watchful) {
      return;
    }
    // One quarry at a time. `bully.js` refused to re-target mid-chase, and a
    // predator that reconsidered every tick would never close the distance.
    if (this.mood.kind === "chasing") {
      return;
    }

    // No further than `pursue` and `retreat` would bother with. Sight reaches
    // past that, but whatever we noticed out there would be dropped again on
    // the same tick, and picked up again on the next, leaving us no time to
    // do anything else.
    for (const ref of this.self.look(view, FLEE_DISTANCE)) {
      const reaction = this.self.disposition.regards(ref);
      if (!reaction) {
        continue;
      }
      switch (reaction.kind) {
        case "chasing":
          // Fear outweighs appetite. A bully on the run would otherwise turn
          // back, into whoever hit it, for the first child it saw.
          if (this.mood.kind === "fleeing") {
            break;
          }
          this.chase(reaction.target);
          return;
        case "fleeing":
          // A child cornered by two bullies runs from both at once, so keep
          // scanning for the rest of them.
          this.flee(ref.eid);
          break;
        default:
          absurd(reaction);
      }
    }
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
    const step = this.nextDrift();
    if (!step) {
      this.mood = IDLE;
      this.self.movement.stop();
      return;
    }
    this.drift(step);
  }

  private pursue(target: EntityId, view: RegionView): void {
    const seen = view.find(target, this.self);
    if (!seen || seen.distance > this.pursuitRange || this.isOverIt(seen)) {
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

  /**
   * Runs until nobody we fear is close, and from all of them until then. One
   * that has dropped out of range still counts while another keeps us running,
   * or we would double back towards it.
   */
  private retreat(view: RegionView): void {
    const threats = [...this.self.attention.focused]
      .map((eid) => view.find(eid, this.self))
      .filter((seen) => seen !== null);

    if (!threats.some((seen) => seen.distance < FLEE_DISTANCE)) {
      this.self.attention.clear();
      this.settle();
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
