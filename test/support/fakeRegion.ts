import type { Entity } from "../../src/entities/entity.ts";
import { Item } from "../../src/entities/item.ts";
import type {
  EntityHost,
  EntityId,
  Faction,
  Point,
  RegionView,
  Sighting,
} from "../../src/entities/types.ts";
import type { RegionEvent } from "../../src/events.ts";
import { type Body, distanceBetween, middleOf } from "../../src/geometry.ts";
import { Inventory } from "../../src/inventory.ts";
import { MT, type RNG } from "../../src/rng.ts";
import type { EntityChanges } from "../../src/shared/messages.ts";
import { Hitmap } from "../../src/terrain.ts";
import type { EntityType } from "../../src/types.ts";

/** The real region's cadence. */
export const TICK_MS = 100;

export interface FakeRegionOptions {
  readonly width?: number;
  readonly height?: number;
  /** Same seed, same construction order, same run. */
  readonly seed?: number;
}

/**
 * Something other entities can see, with nothing behind it.
 *
 * Stands in for whoever a test needs to be *looked at* — a player, usually —
 * without constructing one. Position is mutable: assign to `x` and `y` to walk
 * it around between ticks.
 */
export interface Dummy {
  readonly eid: EntityId;
  readonly type: EntityType;
  readonly faction: Faction | null;
  readonly width: number;
  readonly height: number;
  x: number;
  y: number;
}

/** An update that says where its sender is and where it is going. */
export type LocationUpdate = EntityChanges &
  Required<Pick<EntityChanges, "x" | "y" | "velocity" | "direction">>;

const isLocationUpdate = (changes: EntityChanges): changes is LocationUpdate =>
  changes.velocity !== undefined;

/**
 * An in-memory region for exercising the entity tree: open ground, a clock
 * that only moves when told to, seeded randomness, and a record of everything
 * that was said out loud.
 *
 * It mirrors what `Region` does to the entities it hosts — broadcasts skip
 * their origin, arrivals and departures are announced, everyone in a tick
 * shares one snapshot — so assert on `broadcasts` and on where entities end
 * up, not on their internals.
 *
 *     const region = new FakeRegion();
 *     const sheep = region.place(new Sheep(region), 50, 50);
 *     region.addDummy({ eid: "p1", type: "player", x: 51, y: 50 });
 *     region.advance(20_000);
 *     region.eventsOfType("sound");
 */
export class FakeRegion implements EntityHost {
  readonly id = "overworld,field:0:0";
  readonly width: number;
  readonly height: number;

  /** Open ground unless a test draws walls on it or swaps it out. */
  hitmap: Hitmap;

  /** Milliseconds since the test began. Prefer `advance` to assigning it. */
  now = 0;

  /** Everything hosted and ticking, oldest first. */
  readonly entities = new Set<Entity>();
  /** Everything broadcast, in order, arrivals and departures included. */
  readonly broadcasts: RegionEvent[] = [];
  /** Every `spawn` call, whether or not a factory was registered for it. */
  readonly spawned: Array<{ type: EntityType; eid: EntityId } & Point> = [];

  private readonly pockets = new Map<EntityId, Inventory>();
  private readonly dummies = new Map<EntityId, Dummy>();
  private readonly factories = new Map<EntityType, () => Entity>();
  private readonly seed: number;
  private rngsIssued = 0;

  constructor({
    width = 100,
    height = 100,
    seed = 42,
  }: FakeRegionOptions = {}) {
    this.width = width;
    this.height = height;
    this.seed = seed;
    this.hitmap = new Hitmap(width, height);
  }

  // ----- EntityHost -------------------------------------------------------

  clock(): number {
    return this.now;
  }

  /**
   * Numbered by order of construction and not by eid: eids come from a
   * process-wide counter, so they shift whenever another test is added.
   */
  rngFor(_eid: EntityId): RNG {
    return new MT(this.seed + this.rngsIssued++);
  }

  /** Heard by everyone but whoever said it, just as in `Region`. */
  broadcast(event: RegionEvent): void {
    this.broadcasts.push(event);
    for (const entity of this.entities) {
      if (entity.eid !== event.origin) {
        entity.receive(event);
      }
    }
  }

  add(entity: Entity): void {
    this.entities.add(entity);
    this.broadcast({
      type: "entityAdded",
      origin: entity.eid,
      entity: entity.snapshot(),
    });
  }

  remove(entity: Entity): void {
    this.entities.delete(entity);
    this.broadcast({ type: "entityRemoved", origin: entity.eid });
  }

  /** Builds the real thing if `canSpawn` taught us how, else a dummy. */
  spawn(type: EntityType, x: number, y: number): EntityId {
    const create = this.factories.get(type);
    const eid = create
      ? this.place(create(), x, y).eid
      : this.addDummy({ eid: `spawned${this.spawned.length}`, type, x, y }).eid;
    this.spawned.push({ type, eid, x, y });
    return eid;
  }

  /** Not recorded in `broadcasts`, because it was not one. */
  deliver(eid: EntityId, event: RegionEvent): void {
    for (const entity of this.entities) {
      if (entity.eid === eid) {
        entity.receive(event);
        return;
      }
    }
  }

  /** Only those given pockets pick things up, and only while present. */
  offerItem(eid: EntityId, code: string): boolean {
    if (!this.has(eid)) {
      return false;
    }
    const [given] = this.pockets.get(eid)?.give(code) ?? [false];
    return given;
  }

  /** A snapshot: nothing that happens afterwards changes what it reports. */
  view(): RegionView {
    const seen = new Map<EntityId, Omit<Sighting, "distance">>();
    for (const { eid, type, faction, x, y, width, height } of [
      ...this.entities,
      ...this.dummies.values(),
    ]) {
      seen.set(eid, { eid, type, faction, x, y, width, height });
    }
    const from = (ref: Omit<Sighting, "distance">, body: Body) => ({
      ...ref,
      distance: distanceBetween(middleOf(body), middleOf(ref)),
    });
    return {
      entitiesWithin: (body, radius) =>
        [...seen.values()]
          .map((ref) => from(ref, body))
          .filter((ref) => ref.distance <= radius)
          .sort((a, b) => a.distance - b.distance),
      find: (eid, body) => {
        const ref = seen.get(eid);
        return ref ? from(ref, body) : null;
      },
    };
  }

  // ----- arranging --------------------------------------------------------

  /** Positions an entity, adds it, and hands it back. */
  place<E extends Entity>(entity: E, x: number, y: number): E {
    entity.x = x;
    entity.y = y;
    this.add(entity);
    return entity;
  }

  /** Adds something to be seen. The returned dummy can be walked around. */
  addDummy(
    looks: Pick<Dummy, "eid" | "type" | "x" | "y"> & Partial<Dummy>,
  ): Dummy {
    const dummy = { faction: null, width: 1, height: 1, ...looks };
    this.dummies.set(dummy.eid, dummy);
    return dummy;
  }

  /** Lets an entity or dummy pick items up, into the inventory returned. */
  givePockets(eid: EntityId, capacity: number): Inventory {
    const inventory = new Inventory({ updateInventory() {} }, capacity);
    this.pockets.set(eid, inventory);
    return inventory;
  }

  /** Takes a dummy out of sight, announcing the departure like any other. */
  removeDummy(eid: EntityId): void {
    if (this.dummies.delete(eid)) {
      this.broadcast({ type: "entityRemoved", origin: eid });
    }
  }

  /** Teaches `spawn` to build a real entity for this type. */
  canSpawn(type: EntityType, create: () => Entity): void {
    this.factories.set(type, create);
  }

  /**
   * Swings at a spot on somebody's behalf. Dummies never do so on their own.
   * Whoever is standing there takes the blow on the next tick. `weapon` is an
   * item code; without one, it is bare hands.
   */
  strike(
    attacker: EntityId,
    { x, y }: Point,
    weapon: string | null = null,
  ): void {
    this.broadcast({ type: "attack", origin: attacker, x, y, weapon });
  }

  // ----- time -------------------------------------------------------------

  /**
   * Moves the clock on by one tick and gives everyone a turn. An entity added
   * during the tick waits for the next one. Errors are not caught: a throw
   * from an entity's turn should fail the test.
   */
  tick(): void {
    this.now += TICK_MS;
    const view = this.view();
    // oxlint-disable-next-line no-useless-spread -- a turn can add entities, and a live Set would visit them
    for (const entity of [...this.entities]) {
      entity.tick(this.now, view);
    }
  }

  /** Ticks until at least `ms` *more* milliseconds have passed. */
  advance(ms: number): void {
    const until = this.now + ms;
    while (this.now < until) {
      this.tick();
    }
  }

  // ----- asserting --------------------------------------------------------

  eventsOfType<T extends RegionEvent["type"]>(
    type: T,
  ): Array<Extract<RegionEvent, { type: T }>> {
    return this.broadcasts.filter(
      (event): event is Extract<RegionEvent, { type: T }> =>
        event.type === type,
    );
  }

  /** Every change of course an entity has announced, oldest first. */
  locationUpdates(eid: EntityId): LocationUpdate[] {
    return this.eventsOfType("entityUpdated")
      .filter(({ origin }) => origin === eid)
      .map(({ changes }) => changes)
      .filter(isLocationUpdate);
  }

  /** Items lying on the ground right now. */
  get items(): Item[] {
    return [...this.entities].filter((entity) => entity instanceof Item);
  }

  /** Whether an entity or dummy with this eid is still here. */
  has(eid: EntityId): boolean {
    return (
      this.dummies.has(eid) ||
      [...this.entities].some((entity) => entity.eid === eid)
    );
  }
}
