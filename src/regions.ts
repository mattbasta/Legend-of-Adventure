import type { Entity } from "./entities/entity.ts";
import { Chest } from "./entities/props/chest.ts";
import { Pot } from "./entities/props/pot.ts";
import { createEntity } from "./entities/registry.ts";
import type {
  EntityHost,
  EntityId,
  RegionView,
  Sighting,
} from "./entities/types.ts";
import type { RegionEvent } from "./events.ts";
import { type Body, distanceBetween, middleOf } from "./geometry.ts";
import type { RNG } from "./rng.ts";
import type { LevelData, OfType, RegionMessage } from "./shared/messages.ts";
import { getNameRNG, getTileset, type Hitmap, Terrain } from "./terrain.ts";
import { RegionType, WorldType } from "./terrainGen/constants.ts";
import { isInDungeon } from "./terrainGen/dungeons/index.ts";
import { isDungeonEntrance } from "./terrainGen/fields/dungeonEntrance.ts";
import type { AddedEntity } from "./terrainGen/canvas.ts";
import { EntityType } from "./types.ts";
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
const CLEANUP_TTL = 60 * 1000;

export const TICK_INTERVAL = 100;

const regionCache: Record<string, Region> = {};

/** What the view needs to know about an entity. */
export type Visible = Omit<Sighting, "distance">;

/**
 * Where everything stood at one instant. Positions are copied out, so the
 * answers hold still while the entities themselves carry on moving.
 */
export class RegionSnapshot implements RegionView {
  private readonly seen = new Map<EntityId, Visible>();

  constructor(entities: Iterable<Visible>) {
    for (const { eid, type, x, y, width, height, faction } of entities) {
      this.seen.set(eid, { eid, type, x, y, width, height, faction });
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
  entities: Set<Entity> = new Set();
  entityMap: Map<EntityId, Entity> = new Map();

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

    for (const drawn of this.terrain.entities) {
      this.addDrawn(drawn);
    }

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

    // oxlint-disable-next-line no-useless-spread -- a turn can add entities, and a live Set would visit them
    for (const entity of [...this.entities]) {
      if (!this.entities.has(entity)) {
        // Something that went earlier removed it.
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
  broadcast(event: RegionEvent) {
    const forPlayersOnly =
      event.type === "entityUpdated" || event.type === "entityOverridden";
    for (const entity of this.entities) {
      if (entity.eid === event.origin) {
        continue;
      }
      if (forPlayersOnly && entity.type !== EntityType.player) {
        continue;
      }
      entity.receive(event);
    }
  }

  deliver(eid: EntityId, event: RegionEvent) {
    this.getEntity(eid)?.receive(event);
  }

  offerItem(eid: EntityId, code: string): boolean {
    return this.getEntity(eid)?.pickUp(code) ?? false;
  }

  add(entity: Entity) {
    this.entities.add(entity);
    this.entityMap.set(entity.eid, entity);

    this.broadcast({
      type: "entityAdded",
      origin: entity.eid,
      entity: entity.snapshot(),
    });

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
   * Entities leave for good through their own `remove()`, which calls this.
   * Players changing regions call it themselves.
   */
  remove(entity: Entity) {
    this.entities.delete(entity);
    this.entityMap.delete(entity.eid);
    this.broadcast({ type: "entityRemoved", origin: entity.eid });
  }

  /**
   * Refuses a type that is not in the registry, and says so in the log. The
   * callers are mostly entities taking their turn, and theirs should not end
   * over it.
   */
  spawn(entType: EntityType, x: number, y: number): EntityId | null {
    const ent = createEntity(entType, this);
    if (!ent) {
      logger.error({ regionID: this.id, type: entType }, "cannot spawn type");
      return null;
    }
    ent.x = x;
    ent.y = y;
    this.add(ent);
    return ent.eid;
  }

  /**
   * Brings to life someone or something that the terrain was drawn with.
   * What they are and where was for the generator to say.
   */
  private addDrawn(drawn: AddedEntity) {
    switch (drawn.type) {
      case EntityType.chest: {
        const chest = new Chest(this);
        chest.x = drawn.x;
        chest.y = drawn.y;
        for (const code of drawn.holds) {
          chest.give(code);
        }
        this.add(chest);
        break;
      }
      case EntityType.pot: {
        const pot = new Pot(this, drawn.variant);
        pot.x = drawn.x;
        pot.y = drawn.y;
        if (drawn.hides) {
          pot.hide(drawn.hides);
        }
        this.add(pot);
        break;
      }
      default:
        this.spawn(drawn.type, drawn.x, drawn.y);
    }
  }

  /**
   * Tells a newcomer about everyone who was here first. Only players need it,
   * for their clients to draw; the rest look around for themselves.
   */
  introduce(newcomer: Entity) {
    for (const introduction of this.introductionsFor(newcomer)) {
      newcomer.receive(introduction);
    }
  }

  /** Everyone who is here but for one, who knows about itself. */
  introductionsFor(self: Entity): Array<OfType<RegionMessage, "entityAdded">> {
    return [...this.entities]
      .filter((entity) => entity !== self)
      .map((entity) => ({
        type: "entityAdded",
        origin: null,
        entity: entity.snapshot(),
      }));
  }

  getEntity(eid: string) {
    return this.entityMap.get(eid) || null;
  }

  getRoot() {
    let parent = this.parentID;
    while (parent !== WorldType.Overworld && parent !== WorldType.Ether) {
      parent = getRegionData(parent)[0];
    }
    return parent;
  }

  /** All a client needs to draw this region and walk around in it. */
  describe(): LevelData {
    return {
      level: this.terrain.renderDownTilemap(),
      hitmap: this.terrain.hitmap.toArray(),
      // rd: this.terrain.roundingOut && [...this.terrain.roundingOut],
      tileset: getTileset(this.getRoot(), this.type),
      portals: Array.from(this.terrain.portals.values()).map((portal) =>
        portal.serialize(),
      ),
      can_slide: true,
      kind: this.type,
      h: this.terrain.height,
      w: this.terrain.width,
      x: this.terrain.x,
      y: this.terrain.y,
    };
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

/** Finds an entity by its eid alone, whichever region it is in. */
export function findEntity(eid: EntityId): Entity | null {
  for (const region of Object.values(regionCache)) {
    const entity = region.getEntity(eid);
    if (entity) {
      return entity;
    }
  }
  return null;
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

function isValidRegionID(id: string): boolean {
  const [parent, type, x, y] = getRegionData(id);
  if (parent === WorldType.Ether) {
    // There is no tileset for it, so nobody could be shown what is there.
    return false;
  }
  if (parent === WorldType.Overworld) {
    return type === RegionType.Field;
  }

  if (!isValidRegionID(parent)) {
    return false;
  }

  const [parentWorldType, parentType, parentX, parentY] = getRegionData(parent);
  if (type === RegionType.Dungeon) {
    return (
      (parentType === RegionType.Dungeon ||
        (parentType === RegionType.Field &&
          isDungeonEntrance(parentX, parentY))) &&
      isInDungeon(parent, x, y)
    );
  }
  if (type === RegionType.Field) {
    return parentWorldType === WorldType.Overworld;
  }

  return true;
}
