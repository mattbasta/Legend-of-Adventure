/**
 * Shared vocabulary for the entity system.
 *
 * See docs/entity-system.md.
 */
import type { RegionEvent } from "../events.ts";
import type { Body } from "../geometry.ts";
import type { RNG } from "../rng.ts";
import type { EntityChanges, ParticleMacro } from "../shared/messages.ts";
import type { Voice } from "../shared/voices.ts";
import type { HurtSound, WorldSound } from "../shared/worldSounds.ts";
import type { Hitmap } from "../terrain.ts";
import type { EntityType } from "../types.ts";
import type { Disposition } from "./components/dispositions/disposition.ts";
import type { Entity } from "./entity.ts";

export type EntityId = string;

/**
 * Whose side something is on, for the record. Nothing is decided by it: what a
 * hunter leaves alone goes by type (see `Hostile`), and damage always lands.
 */
export const Faction = {
  undead: "undead",
} as const;
export type Faction = (typeof Faction)[keyof typeof Faction];

export interface Blow {
  /**
   * What the blow is worth, which follows from the weapon. Not what it took:
   * a miss, or a hit on somebody with no health left to lose, is worth just as
   * much.
   */
  readonly damage: number;
  readonly weapon: string | null;
}

/** Every inbound event names its cause, which is what attention filters on. */
export interface Sourced {
  readonly source: EntityId;
}

/**
 * A blow was struck somewhere nearby.
 *
 * There is deliberately no separate "witnessed" event: whether a swing landed
 * is a question about the *receiver's* hitbox, not about the event, so it is
 * answered by `entity.hitsMe(event)` rather than by two event types that
 * would otherwise have to be kept in sync.
 */
export interface AttackEvent extends Sourced {
  readonly x: number;
  readonly y: number;
  readonly blow: Blow;
}

export interface HeardEvent extends Sourced {
  readonly x: number;
  readonly y: number;
  readonly message: string;
}

export interface DepartedEvent extends Sourced {}

/** One tick's worth of discrete events, grouped by kind. */
export interface EventBatch {
  readonly departed: readonly DepartedEvent[];
  readonly attacks: readonly AttackEvent[];
  readonly heard: readonly HeardEvent[];
}

/** What one entity can see of another. Pulled, never pushed. */
export interface Sighting extends Body {
  readonly eid: EntityId;
  readonly type: EntityType;
  readonly faction: Faction | null;
  /** From the middle of whoever is looking to the middle of this. */
  readonly distance: number;
}

/**
 * A read-only view of the region, consistent for the duration of a tick.
 *
 * It reports everything standing in the region — items, chests and pots
 * included, and the asker too. Deciding what is worth reacting to is the
 * disposition's job; a view that hid things would have to know who was
 * looking and why.
 */
export interface RegionView {
  /**
   * Everything no further than `radius` from a body, nearest first.
   *
   * The order is part of the contract: a behavior commits to the first
   * sighting its disposition reacts to, so the order decides who gets chased.
   */
  entitiesWithin(from: Body, radius: number): readonly Sighting[];
  /**
   * Both of these answer from a vantage point, because `Sighting.distance` is
   * the whole reason to look something up — "how far away is it" has no
   * meaning without saying what it is far away *from*. An earlier signature
   * omitted `from` and every caller silently got whatever the region felt
   * like putting there.
   *
   * It is a body rather than a point because distances are from middle to
   * middle. Between corners, something small like an item would be nearer on
   * one side than on the other.
   */
  find(eid: EntityId, from: Body): Sighting | null;
}

/** What an entity needs from the region it lives in. */
export interface EntityHost {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** What is solid. Pathing reads it through `Sentient.pathingContext`. */
  readonly hitmap: Hitmap;
  /**
   * The current time, in the same milliseconds as the `now` handed to `tick`.
   *
   * The host's to answer rather than the entity's, because species schedule
   * their first bleat or howl while they are still being constructed: a clock
   * assigned to the entity afterwards would already be too late.
   */
  clock(): number;
  /** The entity's private source of randomness, asked for once at birth. */
  rngFor(eid: EntityId): RNG;
  broadcast(event: RegionEvent): void;
  add(entity: Entity): void;
  remove(entity: Entity): void;
  /** Returns null, having built nothing, for a type that cannot be spawned. */
  spawn(type: EntityType, x: number, y: number): EntityId | null;
  /**
   * Hands one entity an event as though it had just heard it broadcast, and
   * nobody else. Does nothing if the entity is not here.
   *
   * For whoever was not around when the event went out: something that hatches
   * out of a pot has missed the blow that broke it.
   */
  deliver(eid: EntityId, event: RegionEvent): void;
  /**
   * Offers one item to an entity. True means it was taken, and the caller must
   * then get rid of its copy; false means nothing changed hands.
   *
   * False covers every reason not to: the entity has already left (the caller
   * is working from a snapshot), it is not the sort of thing that picks items
   * up, or its pockets are full. Holding items is not the same as picking them
   * up — a chest does the first and must refuse, or it would swallow whatever
   * was dropped beside it.
   */
  offerItem(eid: EntityId, code: string): boolean;
  view(): RegionView;
}

/** A fixed value, or a set to pick from once at spawn. */
export type PerInstance<T> = T | readonly T[];

/**
 * A sprite, and what goes with it: a Grandma has neither the face nor the voice of
 * a young man.
 */
export interface Look {
  readonly image: string;
  /** Goes by one of these. Omit them for no nametag. */
  readonly names?: PerInstance<string>;
  /** Omit it for something that does not talk. */
  readonly voice?: Voice;
}

export interface SpeciesTraits {
  readonly health: number;
  readonly size: readonly [width: number, height: number];
  readonly speed: number;
  readonly proto: "avatar" | "animal";
  /** A list is resolved once at spawn, so sprites never flicker. */
  readonly looks: PerInstance<Look>;
  readonly faction?: Faction;
  readonly weapon?: string;
  /** Heard with each blow it strikes. Omit it for one that strikes in silence. */
  readonly strikeSound?: WorldSound;
  /**
   * The share of its health below which it runs from whatever hurts it, rather
   * than hit back. Omit it for something that fights to the end.
   */
  readonly fleesBelow?: number;
  /**
   * How long it stays after something that it would not hunt on sight: one of
   * its own, say, that caught it with a stray bite. Omit it for something that
   * never lets go.
   */
  readonly grudgeMs?: number;
  /**
   * How far outside its body, in tiles, a blow from one of its own kind still
   * catches it, going by the weapon. A pack crowds around its prey, so with the
   * usual `ATTACK_WIGGLE_ROOM` every bite would catch the whole pack. Omit it
   * for no special treatment.
   */
  readonly packLeeway?: number;
  readonly hurtParticle: ParticleMacro;
  /** Heard when it is hurt. Omit it for a person's grunt. */
  readonly hurtSound?: HurtSound;
  readonly disposition: Disposition;
}

/** What an entity looks like, on top of what `Entity` says about them all. */
export type EntityDescription = Readonly<
  Omit<EntityChanges, "x" | "y" | "width" | "height" | "velocity" | "direction">
>;

export type Axis = -1 | 0 | 1;
/** A single step in one of the eight directions. */
export type Step = readonly [dx: Axis, dy: Axis];

export type { Point } from "../geometry.ts";
