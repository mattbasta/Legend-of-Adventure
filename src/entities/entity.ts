import type { Logger } from "pino";

import { parseEvent } from "../eventParsing.ts";
import { Event, type EventBodies, EventType } from "../events.ts";
import { isOn } from "../geometry.ts";
import { logger } from "../logger.ts";
import type { RNG } from "../rng.ts";
import type { EntityType } from "../types.ts";
import { absurd } from "../util.ts";
import { ATTACK_WIGGLE_ROOM, TICKLING_FINGERS } from "./constants.ts";
import { EventInbox } from "./inbox.ts";
import type {
  AttackEvent,
  Blow,
  DepartedEvent,
  EntityDescription,
  EntityHost,
  EntityId,
  EventBatch,
  Faction,
  HeardEvent,
  Point,
  RegionView,
  Sighting,
} from "./types.ts";

let nextEid = 0;

/**
 * Names a new entity, uniquely for the life of the process.
 *
 * Every entity has to come here for its eid, the old tree's included: both
 * kinds share regions, and an eid is how a region, its view and the client all
 * tell them apart.
 */
export const allocateEid = (): EntityId => `e${nextEid++}`;

/**
 * The source of an event that names no origin. Never a real eid, so tracking
 * it finds nobody — but the event still counts, because damage always lands.
 */
const NOBODY: EntityId = "";

const DAMAGE_PER_BLOW = 10;

/**
 * How much a blow struck with `weapon` hurts, where null means bare hands.
 *
 * TODO: tell the other weapons apart by kind, prefix and level. Both prior
 * implementations hardcoded one figure and left the same TODO.
 */
export const damageOf = (weapon: string | null): number =>
  weapon === TICKLING_FINGERS ? 0 : DAMAGE_PER_BLOW;

/** `item` is an item code off the wire, where "null" means bare hands. */
const blowFrom = (item: string): Blow => {
  const weapon = item === "null" ? null : item;
  return { damage: damageOf(weapon), weapon };
};

/** Names a scheduled task, for `unschedule`. Never reused by an entity. */
export type TaskId = number;

interface ScheduledTask {
  at: number;
  run: () => void;
}

/**
 * Anything that exists in a region.
 *
 * Owns identity, position, the event inbox, and the scheduler. Everything
 * about being *alive* lives further down the tree.
 */
export abstract class Entity {
  readonly eid: EntityId;
  readonly rng: RNG;

  private cachedLog: Logger | null = null;

  x = 0;
  y = 0;
  width = 1;
  height = 1;

  host: EntityHost;

  protected readonly inbox = new EventInbox();
  private readonly scheduled = new Map<TaskId, ScheduledTask>();
  private nextTaskId: TaskId = 0;
  private removed = false;

  /**
   * A getter rather than a constructor argument so leaves stay declarative.
   * Getters live on the prototype, so unlike a field initializer this is
   * already available while the base constructor runs.
   */
  abstract get type(): EntityType;

  constructor(host: EntityHost) {
    this.eid = allocateEid();
    this.host = host;
    this.rng = host.rngFor(this.eid);
  }

  /** Built lazily: `type` is abstract and unreadable during construction. */
  get log(): Logger {
    return (this.cachedLog ??= logger.child({
      eid: this.eid,
      type: this.type,
    }));
  }

  /** Never affects damage, which always lands. */
  get faction(): Faction | null {
    return null;
  }

  get gone(): boolean {
    return this.removed;
  }

  /** How far outside our footprint a blow still counts as landing. */
  protected get wiggleRoom(): Point {
    return ATTACK_WIGGLE_ROOM;
  }

  /**
   * Whether a blow struck *us*.
   *
   * There is no separate "witnessed attack" event: landing is a question
   * about the receiver's hitbox, so every attack within earshot is delivered
   * to everyone and each entity answers it for itself. A guard reacting to a
   * swing that missed is then the same code path as one reacting to a hit.
   */
  hitsMe(event: AttackEvent): boolean {
    return isOn(this, event, this.wiggleRoom);
  }

  /**
   * Takes an item off the ground, or declines, as anything without pockets
   * does. Holding items is not enough: a chest would swallow whatever was
   * dropped beside it.
   */
  pickUp(_code: string): boolean {
    return false;
  }

  // ----- scheduling -------------------------------------------------------

  /** Read through the host, so it follows us if we change regions. */
  clock(): number {
    return this.host.clock();
  }

  /**
   * Runs `task` on the first tick at least `inMs` from now. Tick-driven
   * rather than setTimeout-driven, so it cannot fire between ticks and dies
   * with the entity. The ID returned will call it off again.
   */
  schedule(task: () => void, inMs: number): TaskId {
    const id = this.nextTaskId++;
    this.scheduled.set(id, { at: this.clock() + inMs, run: task });
    return id;
  }

  /** Like clearTimeout, does nothing if the task has already run. */
  unschedule(id: TaskId): void {
    this.scheduled.delete(id);
  }

  // ----- ingress ----------------------------------------------------------

  /**
   * Called by the region for each broadcast. Sorts the wire event into the
   * inbox; nothing is handled until the next tick.
   *
   * What goes into the inbox is always a fresh plain object. The wire event's
   * `origin` may be the live entity that emitted it, so only its eid is taken.
   */
  receive(event: Event): void {
    if (this.removed) {
      return;
    }
    const source = event.origin?.eid ?? NOBODY;
    // We already know what we did. The old tree never had to say so, because
    // Region.broadcast skips an event's origin; checking here as well means
    // the rule holds however the event reached us.
    if (source === this.eid) {
      return;
    }

    const parsed = parseEvent(event);
    if (!parsed) {
      this.log.debug({ type: event.type }, "ignoring malformed event");
      return;
    }

    switch (parsed.type) {
      case EventType.DIRECT_ATTACK: {
        const { x, y, item } = parsed.body;
        this.inbox.pushAttack({ source, x, y, blow: blowFrom(item) });
        return;
      }

      case EventType.CHAT: {
        const { x, y, message } = parsed.body;
        this.inbox.pushHeard({ source, x, y, message });
        return;
      }

      case EventType.DEATH:
        // As before the redesign, a death that names nobody is no news.
        if (source !== NOBODY) {
          this.inbox.pushDeparted({ source });
        }
        return;

      // The one event whose body, not its origin, says who it is about.
      case EventType.REGION_EXIT:
        this.inbox.pushDeparted({ source: parsed.body });
        return;

      // Where things are is pulled from the RegionView at tick time.
      case EventType.REGION_ENTRANCE:
      case EventType.SPAWN:
      case EventType.ENTITY_UPDATE:
        return;

      // Presentation, addressed to clients; nothing here perceives it.
      case EventType.SOUND:
      case EventType.PARTICLE:
      case EventType.PARTICLE_MACRO:
      case EventType.EFFECT:
      case EventType.EFFECT_CLEAR:
        return;

      // Declared by the protocol, but never sent by anything.
      case EventType.SPLASH_ATTACK:
      case EventType.GIVE:
        return;

      default:
        absurd(parsed);
    }
  }

  // ----- tick -------------------------------------------------------------

  tick(now: number, view: RegionView): void {
    if (this.removed) {
      return;
    }
    this.dispatch(this.inbox.drain());
    if (this.removed) {
      return;
    }
    this.runScheduled(now);
  }

  /**
   * Order is deliberate. Departures first, so nothing downstream acts on an
   * entity that has already left. Attacks next, because being hit is the most
   * urgent stimulus and should displace whatever we were attending to. Speech
   * last, being the least urgent.
   */
  protected dispatch(batch: EventBatch): void {
    if (batch.departed.length) {
      this.onDeparted(batch.departed);
    }
    if (batch.attacks.length) {
      this.onAttack(batch.attacks);
    }
    if (batch.heard.length) {
      this.onHeard(batch.heard);
    }
  }

  protected onDeparted(_events: readonly DepartedEvent[]): void {}
  protected onAttack(_events: readonly AttackEvent[]): void {}
  protected onHeard(_events: readonly HeardEvent[]): void {}

  private runScheduled(now: number): void {
    // Settled up front, because tasks schedule and unschedule one another.
    // Newest first, as it has always been.
    const due = [...this.scheduled].filter(([, { at }]) => at <= now).reverse();
    for (const [id, task] of due) {
      // Called off by a task that ran before it, or by our removal.
      if (!this.scheduled.delete(id)) {
        continue;
      }
      try {
        task.run();
      } catch (err) {
        this.log.error({ err }, "scheduled task failed");
      }
    }
  }

  // ----- perception -------------------------------------------------------

  /**
   * Everything we can see from where we are standing, ourselves excluded.
   *
   * The exclusion has to happen here: `entitiesWithin` is asked about a body
   * rather than an entity, so it has no idea who is doing the looking — and
   * an unfiltered sighting of ourselves is a wolf that decides to give chase
   * to a wolf.
   */
  look(view: RegionView, radius: number): readonly Sighting[] {
    const seen = view.entitiesWithin(this, radius);
    return seen.filter((ref) => ref.eid !== this.eid);
  }

  // ----- outbound ---------------------------------------------------------

  emit<T extends EventType>(type: T, body: EventBodies[T]): void {
    this.host.broadcast(new Event(type, body, this));
  }

  /** Plays a sound at our feet, which is where nearly all of them happen. */
  sound(id: string): void {
    this.emit(EventType.SOUND, `${id}:${this.x}:${this.y}`);
  }

  remove(): void {
    if (this.removed) {
      return;
    }
    this.removed = true;
    this.scheduled.clear();
    this.inbox.clear();
    this.host.remove(this);
  }

  // ----- serialization ----------------------------------------------------

  /** Species-specific fields merged into the client's entity record. */
  abstract describe(): EntityDescription;

  protected snapshot(): object {
    return {
      eid: this.eid,
      type: this.type,
      x: this.x,
      y: this.y,
      height: this.height,
      width: this.width,
      ...this.describe(),
    };
  }

  /**
   * The wire form, which must stay compact: `add` and `epu` bodies are
   * `<json>\n<x> <y>` and the client splits on the first newline, so
   * pretty-printed JSON would truncate the record. Use `inspect()` for logs.
   */
  toString(): string {
    return JSON.stringify(this.snapshot());
  }

  /** Readable dump for logging and debugging. Never goes on the wire. */
  inspect(): string {
    return JSON.stringify(this.snapshot(), null, 2);
  }
}
