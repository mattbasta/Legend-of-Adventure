import { WEAPON_RAW_PREFIXES } from "./entities/constants.ts";
import { Entity } from "./entities/entity.ts";
import { Chest } from "./entities/props/chest.ts";
import { Pot } from "./entities/props/pot.ts";
import { createEntity } from "./entities/registry.ts";
import type {
  EntityHost,
  EntityId,
  Faction,
  RegionView,
  Sighting,
} from "./entities/types.ts";
import { VirtualEntity } from "./entity.ts";
import { Event, EventType } from "./events.ts";
import { type Body, distanceBetween, middleOf } from "./geometry.ts";
import type { RNG } from "./rng.ts";
import {
  getCoordOption,
  getCoordRNG,
  getNameRNG,
  getTileset,
  type Hitmap,
  Terrain,
} from "./terrain.ts";
import { RegionType, WorldType } from "./terrainGen/constants.ts";
import { type Entity as LegacyEntity, EntityType } from "./types.ts";
import { logger } from "./logger.ts";

export type RegionData = [
  world: WorldType,
  regionType: RegionType,
  x: number,
  y: number,
  instance: number | null,
];

const DEFAULT_REGION_DATA: RegionData = [
  WorldType.Overworld,
  RegionType.Field,
  0,
  0,
  null,
];
const ODDS_DUNGEON = 14;
const ODDS_TOWN = 9;
const CLEANUP_TTL = 60 * 1000;

export const MAX_ENTITIES_PER_FIELD = 5;
export const MAX_ENTITIES_PER_DUNGEON = 4;
export const MAX_SOLDIERS_PER_TOWN = 3;
export const MIN_SOLDIERS_PER_TOWN = 1;
export const SOLDIER_IN_HOUSE_ODDS = 2;
export const TRADER_IN_HOUSE_ODDS = 4;
export const WOLF_ODDS = 4;
export const DEATH_WAKER_ODDS = 4;

export const MAX_ITEMS_PER_SHOP_CHEST = 10;
export const MIN_ITEMS_PER_SHOP_CHEST = 1;
export const ODDS_SHOP_CHEST_EMPTY = 2; // out of 10
export const ODDS_SHOP_CHEST_POTION = 2; // out of 10
export const ODDS_SHOP_CHEST_SWORD = 2; // out of 10
export const ODDS_SHOP_CHEST_GUARD = 1; // out of 10
export const SHOP_CHEST_SWORD_MAX_LEV = 10;

export const TICK_INTERVAL = 100;

const regionCache: Record<string, Region> = {};

/**
 * Anything that can live in a region, from either entity tree. Tell them apart
 * with `instanceof Entity`.
 */
export type Resident = LegacyEntity | Entity;

/**
 * What the view needs to know about an entity. Both entity trees satisfy it
 * structurally; only the new one (src/entities/entity.ts) has a `faction`, so
 * old entities are seen as belonging to none.
 */
export interface Visible extends Body {
  readonly eid: EntityId;
  readonly type: EntityType;
  readonly faction?: Faction | null;
}

/**
 * Where everything stood at one instant. Positions are copied out, so the
 * answers hold still while the entities themselves carry on moving.
 */
export class RegionSnapshot implements RegionView {
  private readonly seen = new Map<EntityId, Omit<Sighting, "distance">>();

  constructor(entities: Iterable<Visible>) {
    for (const { eid, type, x, y, width, height, faction } of entities) {
      this.seen.set(eid, {
        eid,
        type,
        x,
        y,
        width,
        height,
        faction: faction ?? null,
      });
    }
  }

  entitiesWithin(from: Body, radius: number): readonly Sighting[] {
    const middle = middleOf(from);
    const sightings: Sighting[] = [];
    for (const ref of this.seen.values()) {
      const distance = distanceBetween(middle, middleOf(ref));
      if (distance <= radius) {
        sightings.push({ ...ref, distance });
      }
    }
    return sightings.sort((a, b) => a.distance - b.distance);
  }

  find(eid: EntityId, from: Body): Sighting | null {
    const ref = this.seen.get(eid);
    if (!ref) {
      return null;
    }
    const distance = distanceBetween(middleOf(from), middleOf(ref));
    return { ...ref, distance };
  }
}

export class Region implements EntityHost {
  id: string;
  type: RegionType;
  parentID: string | WorldType;
  x: number;
  y: number;
  instance: number | null;

  cleanup: null | ReturnType<typeof setTimeout> = null;

  terrain: Terrain;
  entities: Set<Resident> = new Set();
  entityMap: Map<EntityId, Resident> = new Map();

  ticker: ReturnType<typeof setInterval>;

  private snapshot: RegionSnapshot | null = null;

  constructor(
    parent: string | WorldType,
    type: RegionType,
    x: number,
    y: number,
    instance: number | null = null,
  ) {
    this.parentID = parent;
    this.type = type;
    this.x = x;
    this.y = y;
    this.instance = instance;

    this.id = getRegionID(parent, type, x, y, instance);
    regionCache[this.id] = this;

    this.terrain = new Terrain(this);

    this.populateEntities();

    this.ticker = setInterval(this.tick, TICK_INTERVAL);
  }

  prepForDeletion() {
    this.cleanup = setTimeout(() => {
      delete regionCache[this.id];
      clearInterval(this.ticker);
    }, CLEANUP_TTL);
  }

  /**
   * Stops this region's timers and drops it from the cache. Without this a
   * region's tick interval keeps the event loop alive until the idle reaper
   * fires, so the process cannot exit promptly.
   */
  dispose() {
    clearInterval(this.ticker);
    if (this.cleanup) {
      clearTimeout(this.cleanup);
      this.cleanup = null;
    }
    delete regionCache[this.id];
  }

  /**
   * Gives everyone a turn. An entity added during the tick waits for the next
   * one, since the view everyone is working from does not have it yet.
   */
  tick = () => {
    const now = this.clock();
    this.snapshot = new RegionSnapshot(this.entities);
    const view = this.view();

    for (const entity of [...this.entities]) {
      if (!this.entities.has(entity)) {
        // Something that went earlier removed it.
        continue;
      }
      if (!(entity instanceof Entity)) {
        entity.tick();
        continue;
      }
      try {
        entity.tick(now, view);
      } catch (err) {
        // This runs in a timer, where a throw would take the server down. One
        // broken creature should cost no more than its own turn.
        entity.log.error({ err }, "entity tick failed");
      }
    }

    if (!this.hasPlayers() && !this.cleanup) {
      this.prepForDeletion();
    }
  };

  /**
   * What the region looks like this tick.
   *
   * Taken once, as each tick begins, so every entity decides from the same
   * picture regardless of its turn order. Arrivals, departures and movement
   * during a tick all show up in the next one.
   */
  view(): RegionView {
    return (this.snapshot ??= new RegionSnapshot(this.entities));
  }

  private hasPlayers(): boolean {
    for (const entity of this.entities) {
      if (entity.type === EntityType.player) {
        return true;
      }
    }
    return false;
  }

  // ----- EntityHost -------------------------------------------------------

  get width(): number {
    return this.terrain.width;
  }

  get height(): number {
    return this.terrain.height;
  }

  get hitmap(): Hitmap {
    return this.terrain.hitmap;
  }

  /** Every entity's idea of the time, and the `now` handed to their ticks. */
  clock(): number {
    return Date.now();
  }

  rngFor(eid: EntityId): RNG {
    return getNameRNG(`${this.id}:${eid}`);
  }

  /**
   * Tells everyone but whoever said it.
   *
   * Position updates go to players only, whose clients draw from them. NPCs
   * and items look around for themselves, through the view, so telling them
   * would be a message per mover per bystander that nobody reads.
   */
  broadcast(event: Event) {
    const forPlayersOnly = event.type === EventType.ENTITY_UPDATE;
    for (const entity of this.entities) {
      if (entity.eid === event.origin?.eid) {
        continue;
      }
      if (forPlayersOnly && entity.type !== EntityType.player) {
        continue;
      }
      hear(entity, event);
    }
  }

  deliver(eid: EntityId, event: Event) {
    const entity = this.getEntity(eid);
    if (entity) {
      hear(entity, event);
    }
  }

  offerItem(eid: EntityId, code: string): boolean {
    const entity = this.getEntity(eid);
    return entity instanceof Entity && entity.pickUp(code);
  }

  add(entity: Entity) {
    this.addEntity(entity);
  }

  /**
   * Entities leave for good through their own `remove()`, which calls this.
   * Players changing regions call it themselves.
   */
  remove(entity: Entity) {
    this.removeEntity(entity);
  }

  // ----- population -------------------------------------------------------

  isDungeonEntrance() {
    if (
      this.parentID !== WorldType.Overworld &&
      this.parentID !== WorldType.Ether
    ) {
      return false;
    }

    return isDungeonPos(this.x, this.y);
  }
  isTown() {
    if (
      this.parentID !== WorldType.Overworld &&
      this.parentID !== WorldType.Ether &&
      this.type !== RegionType.Field
    ) {
      return false;
    }

    return isTownPos(this.x, this.y);
  }
  populateEntities() {
    const rng = getCoordRNG(this.x, this.y, this.instance);

    const placeEntity = (entType: EntityType) => {
      let entW = 1;
      let entH = 1;
      while (true) {
        const x = rng.uniform() * (this.terrain.width - 2 - entW) + 1;
        const y = rng.uniform() * (this.terrain.height - 2 - entH) + 1;
        if (!this.terrain.hitmap.fits(x, y, entW, entH)) {
          continue;
        }
        this.spawn(entType, x, y);
        break;
      }
    };

    switch (this.type) {
      case RegionType.Field:
        this.populateFieldEntities(rng, placeEntity);
        break;

      case RegionType.Shop:
        // Shops historically fell through into the House case, spawning two
        // extra homelies before the shared House population logic.
        placeEntity(EntityType.homely);
        placeEntity(EntityType.homely);
        placeEntity(EntityType.homely);
        placeEntity(EntityType.homely);
        this.populateHouseEntities(rng, placeEntity);
        break;

      case RegionType.House:
        placeEntity(EntityType.homely);
        placeEntity(EntityType.homely);
        this.populateHouseEntities(rng, placeEntity);
        break;

      case RegionType.Dungeon:
        this.populateDungeonEntities(rng, placeEntity);
        break;
    }
  }

  populateFieldEntities(rng: RNG, placeEntity: (type: EntityType) => void) {
    const entCount = rng.uniform() * MAX_ENTITIES_PER_FIELD;
    for (let i = 0; i < entCount; i++) {
      placeEntity(i % WOLF_ODDS === 0 ? EntityType.wolf : EntityType.sheep);
    }

    if (this.isTown()) {
      const soldierCount = rng.range(
        MIN_SOLDIERS_PER_TOWN,
        MAX_SOLDIERS_PER_TOWN,
      );
      for (let i = 0; i < soldierCount; i++) {
        placeEntity(EntityType.soldier);
      }

      placeEntity(EntityType.bully);
      placeEntity(EntityType.child);
      placeEntity(EntityType.child);
      placeEntity(EntityType.child);

      placeEntity(EntityType.trader);
    }
  }

  populateHouseEntities(rng: RNG, placeEntity: (type: EntityType) => void) {
    if (rng.range(0, SOLDIER_IN_HOUSE_ODDS) === 0) {
      placeEntity(EntityType.soldier);
    }
    if (rng.range(0, TRADER_IN_HOUSE_ODDS) === 0) {
      placeEntity(EntityType.trader);
    }

    const totalTiles = this.terrain.tiles.length;

    for (let i = 0; i < totalTiles; i++) {
      const tile = this.terrain.tiles[i];
      const x = i % this.terrain.width;
      const y = Math.floor(i / this.terrain.width);
      if (tile === 58) {
        this.placeChestShop(x, y + 0.75, rng);
      } else if (tile === 59) {
        this.placePotShop(x, y + 1, rng);
      }
    }
  }

  populateDungeonEntities(rng: RNG, placeEntity: (type: EntityType) => void) {
    const entCount = rng.range(0, MAX_ENTITIES_PER_DUNGEON);
    for (let i = 0; i < entCount; i++) {
      placeEntity(
        i % DEATH_WAKER_ODDS === 0 ? EntityType.deathWaker : EntityType.zombie,
      );
    }
  }

  placeChestShop(x: number, y: number, rng: RNG) {
    const chest = new Chest(this);
    chest.x = x;
    chest.y = y;

    const items = rng.range(MIN_ITEMS_PER_SHOP_CHEST, MAX_ITEMS_PER_SHOP_CHEST);
    for (let i = 0; i < items; i++) {
      let code;
      if (rng.range(0, 10) < ODDS_SHOP_CHEST_SWORD) {
        code = `wsw.${
          WEAPON_RAW_PREFIXES[rng.range(0, WEAPON_RAW_PREFIXES.length - 1)]
        }.${rng.range(1, SHOP_CHEST_SWORD_MAX_LEV)}`;
      } else {
        if (rng.range(0, 10) < ODDS_SHOP_CHEST_POTION) {
          code = `p${rng.range(0, 10)}`;
        } else {
          code = `f${rng.range(0, 9)}`;
        }
      }
      chest.give(code);
    }
    this.add(chest);
  }
  placePotShop(x: number, y: number, rng: RNG) {
    const pot = new Pot(this, rng.range(0, 3));
    pot.x = x;
    // The offset is where shop pots have stood since the start of this port.
    pot.y = y + 0.25;
    this.fillPot(pot, rng);
    this.add(pot);
  }
  private fillPot(pot: Pot, rng: RNG) {
    if (rng.range(0, 10) < ODDS_SHOP_CHEST_EMPTY) {
      return;
    } else if (rng.range(0, 10) < ODDS_SHOP_CHEST_GUARD) {
      pot.hide({ ambush: EntityType.soldier });
      return;
    } else if (rng.range(0, 10) < ODDS_SHOP_CHEST_SWORD) {
      pot.hide({
        item: `wsw.${
          WEAPON_RAW_PREFIXES[rng.range(0, WEAPON_RAW_PREFIXES.length - 1)]
        }.${rng.range(0, SHOP_CHEST_SWORD_MAX_LEV)}`,
      });
    } else {
      if (rng.range(0, 10) < ODDS_SHOP_CHEST_POTION) {
        pot.hide({ item: `p${rng.range(0, 10)}` });
      } else {
        pot.hide({ item: `f${rng.range(0, 9)}` });
      }
    }
  }

  addEntity(entity: Resident) {
    this.entities.add(entity);
    this.entityMap.set(entity.eid, entity);

    this.broadcast(
      new Event(
        EventType.REGION_ENTRANCE,
        `${entity}\n${entity.x} ${entity.y}`,
        entity,
      ),
    );

    if (entity.type !== EntityType.player) {
      return;
    }
    this.introduce(entity);
    if (this.cleanup) {
      clearTimeout(this.cleanup);
      this.cleanup = null;
    }
  }

  /**
   * Tells a newcomer about everyone who was here first. Only players need it,
   * for their clients to draw; the rest look around for themselves.
   */
  introduce(newcomer: Resident) {
    for (const entity of this.entities) {
      if (entity === newcomer) {
        continue;
      }
      hear(
        newcomer,
        new Event(
          EventType.REGION_ENTRANCE,
          `${entity}\n${entity.x} ${entity.y}`,
        ),
      );
    }
  }

  removeEntity(entity: Resident) {
    this.entities.delete(entity);
    this.entityMap.delete(entity.eid);
    this.broadcast(new Event(EventType.REGION_EXIT, entity.eid, entity));
  }

  getEntity(eid: string) {
    return this.entityMap.get(eid) || null;
  }

  spawn(entType: EntityType, x: number, y: number): EntityId {
    // A type with no species of its own gets an inert placeholder.
    const ent = createEntity(entType, this) ?? new VirtualEntity(entType, this);
    ent.x = x;
    ent.y = y;
    this.addEntity(ent);
    return ent.eid;
  }

  getRoot() {
    let parent = this.parentID;
    while (parent !== WorldType.Overworld && parent !== WorldType.Ether) {
      parent = getRegionData(parent)[0];
    }
    return parent;
  }

  toString() {
    return JSON.stringify({
      level: this.terrain.renderDownTilemap(),
      hitmap: this.terrain.hitmap.toArray(),
      // rd: this.terrain.roundingOut && [...this.terrain.roundingOut],
      tileset: getTileset(this.getRoot(), this.type),
      portals: Array.from(this.terrain.portals.values()).map((portal) =>
        portal.serialize(),
      ),
      can_slide: true,
      h: this.terrain.height,
      w: this.terrain.width,
      x: this.terrain.x,
      y: this.terrain.y,
    });
  }
}

/** Hands an event to an entity in whichever way its tree expects. */
function hear(entity: Resident, event: Event) {
  if (entity instanceof Entity) {
    entity.receive(event);
  } else {
    entity.onEvent(event);
  }
}

function getRegionID(
  parent: string,
  type: string,
  x: number,
  y: number,
  instance: number | null = null,
) {
  return (
    `${parent},${type}:${x}:${y}` + (instance != null ? `:${instance}` : "")
  );
}

/** Disposes every cached region; used when shutting the server down. */
export function disposeAllRegions() {
  for (const region of Object.values(regionCache)) {
    region.dispose();
  }
}

export function getRegion(
  parent: string | WorldType,
  type: RegionType,
  x: number,
  y: number,
  instance: number | null = null,
) {
  const regionID = getRegionID(parent, type, x, y, instance);

  if (!isValidRegionID(regionID)) {
    logger.warn({ regionID }, "invalid region ID requested");
    return null;
  }

  if (regionID in regionCache) {
    if (regionCache[regionID]!.cleanup) {
      clearTimeout(regionCache[regionID]!.cleanup!);
    }
    return regionCache[regionID]!;
  }

  return new Region(parent, type, x, y, instance);
}

export function getRegionData(id: string): RegionData {
  const split = id.split(",");
  if (split.length < 2) {
    return DEFAULT_REGION_DATA;
  }

  const regSplit = split[split.length - 1]!.split(":");
  if (regSplit.length < 3) {
    return DEFAULT_REGION_DATA;
  }

  const parent = split.slice(0, -1).join(",") as RegionData[0];
  const x = parseFloat(regSplit[1]!);
  const y = parseFloat(regSplit[2]!);
  const instance: number | null =
    regSplit.length === 4 ? parseFloat(regSplit[3]!) : null;
  return [parent, regSplit[0] as RegionData[1], x, y, instance];
}

function isDungeonPos(x: number, y: number): boolean {
  return (x === 1 && y === 0) || getCoordOption(x, y, ODDS_DUNGEON);
}

function isTownPos(x: number, y: number): boolean {
  return (x === 0 && y === 0) || getCoordOption(x, y, ODDS_TOWN);
}

function isValidRegionID(id: string): boolean {
  const [parent, type] = getRegionData(id);
  if (parent === WorldType.Overworld || parent === WorldType.Ether) {
    return type === RegionType.Field;
  }

  if (!isValidRegionID(parent)) {
    return false;
  }

  const [parentWorldType, parentType, parentX, parentY] = getRegionData(parent);
  if (type === RegionType.Dungeon) {
    return (
      parentType === RegionType.Dungeon ||
      (parentType === RegionType.Field && isDungeonPos(parentX, parentY))
    );
  }
  if (type === RegionType.Field) {
    return (
      parentWorldType === WorldType.Overworld ||
      parentWorldType === WorldType.Ether
    );
  }

  return true;
}
