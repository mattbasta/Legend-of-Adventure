import type { Event } from "./events.ts";
import type { Inventory } from "./inventory.ts";
import type { Region } from "./regions.ts";

export const EntityType = {
  player: "player",
  item: "item",
  chest: "chest",
  pot: "pot",

  homely: "homely",
  soldier: "soldier",
  child: "child",
  bully: "bully",
  trader: "trader",

  deathWaker: "death_waker",
  zombie: "zombie",

  wolf: "wolf",
  sheep: "sheep",
} as const;
export type EntityType = (typeof EntityType)[keyof typeof EntityType];

/** Types that are not alive. A new kind of prop or item belongs in here. */
export const INANIMATE_TYPES: ReadonlySet<EntityType> = new Set([
  EntityType.item,
  EntityType.chest,
  EntityType.pot,
]);

/** Types that are already dead. They do not hunt one another. */
export const UNDEAD_TYPES: ReadonlySet<EntityType> = new Set([
  EntityType.zombie,
  EntityType.deathWaker,
]);

/** Every type that is up and about, the undead included, but for these. */
export const everyoneBut = (
  spared: ReadonlySet<EntityType>,
): ReadonlySet<EntityType> =>
  new Set(
    Object.values(EntityType).filter(
      (type) => !INANIMATE_TYPES.has(type) && !spared.has(type),
    ),
  );

export type Entity = {
  // Entity ID
  eid: string;
  type: EntityType;

  // Position
  x: number;
  y: number;
  // Size
  height: number;
  width: number;
  // Facing direction
  dirX: number;
  dirY: number;

  region: Region;

  inventory?: Inventory;
  updateInventory(): void;

  tick: () => void;
  onEvent: (event: Event) => void;

  setEffect(effect: string, ttl: number): void;

  getMetadata(): Record<string, any>;
};
