import type { Logger } from "pino";

import { Event, type EventBodies, EventType } from "../events.ts";
import { logger } from "../logger.ts";
import type { RNG } from "../rng.ts";
import { getNameRNG } from "../terrain.ts";
import type { EntityType } from "../types.ts";
import { ATTACK_WIGGLE_ROOM } from "./constants.ts";
import { EventInbox } from "./inbox.ts";
import type {
  AttackEvent,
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

  /** Injectable so behaviour tests can run on a fake clock. */
  clock: () => number = Date.now;

  protected readonly inbox = new EventInbox();
  private readonly scheduled: ScheduledTask[] = [];
  private removed = false;

  /**
   * A getter rather than a constructor argument so leaves stay declarative.
   * Getters live on the prototype, so unlike a field initializer this is
   * already available while the base constructor runs.
   */
  abstract get type(): EntityType;

  constructor(host: EntityHost) {
    this.eid = `e${nextEid++}`;
    this.host = host;
    this.rng = getNameRNG(`${host.id}:${this.eid}`);
  }

  /** Built lazily: `type` is abstract and unreadable during construction. */
  get log(): Logger {
    return (this.cachedLog ??= logger.child({
      eid: this.eid,
      type: this.type,
    }));
  }

  /** Factions constrain targeting only; they never affect damage. */
  get faction(): Faction | null {
    return null;
  }

  get gone(): boolean {
    return this.removed;
  }

  /** How far outside our footprint a blow still counts as landing. */
  protected get wiggleRoom(): Point {
    return { x: ATTACK_WIGGLE_ROOM, y: ATTACK_WIGGLE_ROOM };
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
    const { x: wx, y: wy } = this.wiggleRoom;
    return !(
      event.x < this.x - wx ||
      event.x > this.x + this.width + wx ||
      event.y < this.y - this.height - wy ||
      event.y > this.y + wy
    );
  }

  // ----- scheduling -------------------------------------------------------

  /**
   * Runs `task` on the first tick at least `inMs` from now. Tick-driven
   * rather than setTimeout-driven, so it cannot fire between ticks and dies
   * with the entity.
   */
  schedule(task: () => void, inMs: number): void {
    this.scheduled.push({ at: this.clock() + inMs, run: task });
  }

  // ----- ingress ----------------------------------------------------------

  /**
   * Called by the region for each broadcast. Sorts the wire event into the
   * inbox; nothing is handled until the next tick.
   *
   * TODO: translate from the wire Event via parseEvent(). Position updates
   * are deliberately not handled here at all — those are pulled from the
   * RegionView.
   */
  receive(_event: Event): void {
    throw new Error("TODO: wire Event -> inbox translation");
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
    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      const task = this.scheduled[i]!;
      if (task.at > now) {
        continue;
      }
      this.scheduled.splice(i, 1);
      try {
        task.run();
      } catch (err) {
        this.log.error({ err }, "scheduled task failed");
      }
      if (this.removed) {
        return;
      }
    }
  }

  // ----- perception -------------------------------------------------------

  /**
   * Everything we can see from where we are standing, ourselves excluded.
   *
   * The exclusion has to happen here: `entitiesWithin` is asked about a point
   * rather than an entity, so it has no idea who is doing the looking — and
   * an unfiltered sighting of ourselves is a wolf that decides to give chase
   * to a wolf.
   */
  look(view: RegionView, radius: number): readonly Sighting[] {
    const seen = view.entitiesWithin(this.x, this.y, radius);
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
    this.scheduled.length = 0;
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
