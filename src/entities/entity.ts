import type { Logger } from "pino";

import type { RegionEvent, Unsigned } from "../events.ts";
import { isOn } from "../geometry.ts";
import { logger } from "../logger.ts";
import type { RNG } from "../rng.ts";
import type { EntityRecord } from "../shared/messages.ts";
import type { SoundArgs, WorldSound } from "../shared/worldSounds.ts";
import type { EntityType } from "../types.ts";
import { absurd } from "../util.ts";
import {
  ATTACK_WIGGLE_ROOM,
  CREATURE_WEAPON_PREFIX,
  TICKLING_FINGERS,
  WEAPON_WEIGHTS,
} from "./constants.ts";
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

/** For anything that can be picked up and swung, so in effect for players. */
const ITEM_COOLDOWN_MS = 750;
/** As it was in the Python version; the Go one struck on every tick. */
const CREATURE_COOLDOWN_MS = 1_500;

/**
 * How long whoever strikes with `weapon` has to wait before striking again,
 * where null means bare hands.
 *
 * TODO: tell the items apart, along with `damageOf`.
 */
export const cooldownOf = (weapon: string | null): number =>
  weapon === null || weapon.startsWith(CREATURE_WEAPON_PREFIX)
    ? CREATURE_COOLDOWN_MS
    : ITEM_COOLDOWN_MS;

/** From 0 to 1, for how it sounds. Whatever is not an item is as heavy as a sword. */
export const weightOf = (weapon: string): number =>
  WEAPON_WEIGHTS[weapon.slice(1, 3)] ?? 0.5;

const blowFrom = (weapon: string | null): Blow => ({
  damage: damageOf(weapon),
  weapon,
});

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
    this.eid = this.createEid();
    this.host = host;
    this.rng = host.rngFor(this.eid);
  }

  /**
   * Names us, uniquely for the life of the process: an eid is how a region, its
   * view and the client all tell entities apart. This runs while the base
   * constructor does, so an override cannot use any fields.
   */
  protected createEid(): EntityId {
    return `e${nextEid++}`;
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
   * Called by the region for each broadcast. Sorts the event into the inbox;
   * nothing is handled until the next tick.
   *
   * Everybody is handed the same event, so it must not be changed.
   */
  receive(event: RegionEvent): void {
    if (this.removed) {
      return;
    }
    const source = event.origin ?? NOBODY;
    // We already know what we did. Region.broadcast skips an event's origin,
    // and checking here as well means the rule holds however it reached us.
    if (source === this.eid) {
      return;
    }

    switch (event.type) {
      case "attack": {
        const { x, y, weapon } = event;
        this.inbox.pushAttack({ source, x, y, blow: blowFrom(weapon) });
        return;
      }

      case "chat": {
        const { x, y, text } = event;
        this.inbox.pushHeard({ source, x, y, message: text });
        return;
      }

      // The dead are removed as well, but the inbox counts them only once.
      case "entityDied":
      case "entityRemoved":
        this.inbox.pushDeparted({ source });
        return;

      // Where things are is pulled from the RegionView at tick time.
      case "entityAdded":
      case "entityUpdated":
      case "entityOverridden":
        return;

      // Presentation, addressed to clients; nothing here perceives it.
      case "sound":
      case "particles":
        return;

      default:
        absurd(event);
    }
  }

  // ----- tick -------------------------------------------------------------

  tick(now: number, _view: RegionView): void {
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

  /** Tells everybody else in the region. */
  emit(event: Unsigned<RegionEvent>): void {
    this.host.broadcast({ ...event, origin: this.eid });
  }

  /** Plays a sound at our feet, which is where nearly all of them happen. */
  sound<Name extends WorldSound>(name: Name, args?: SoundArgs<Name>): void {
    const { x, y } = this;
    this.emit({ type: "sound", sound: name, x, y, ...(args && { args }) });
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

  /** All there is to know about us for whoever has to draw us. */
  snapshot(): EntityRecord {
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

  /** Readable dump for logging and debugging. */
  inspect(): string {
    return JSON.stringify(this.snapshot(), null, 2);
  }
}
