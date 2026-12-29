import { EntityType } from "../types.ts";
import type { Entity } from "./entity.ts";
import { Item } from "./item.ts";
import { Chest } from "./props/chest.ts";
import { Pot } from "./props/pot.ts";
import { Bully } from "./species/bully.ts";
import { Child } from "./species/child.ts";
import { DeathWaker } from "./species/deathWaker.ts";
import { Homely } from "./species/homely.ts";
import { Sheep } from "./species/sheep.ts";
import { Soldier } from "./species/soldier.ts";
import { Trader } from "./species/trader.ts";
import { Wolf } from "./species/wolf.ts";
import { Zombie } from "./species/zombie.ts";
import type { EntityHost } from "./types.ts";

/** An item has to be *something*, and meat is what most of them are. */
const DEFAULT_ITEM = "f5";

type Create = (host: EntityHost) => Entity;

/**
 * What to build for each type. That is all of them but the player, who comes
 * in over a socket. Leaving out any other type does not compile.
 *
 * These are the bare versions, with nothing but a type to go on: a chest is
 * empty and a pot hides nothing. Whoever wants more constructs one directly.
 */
const CREATE: Partial<Record<EntityType, Create>> = {
  [EntityType.item]: (host) => new Item(host, DEFAULT_ITEM),
  [EntityType.chest]: (host) => new Chest(host),
  [EntityType.pot]: (host) => new Pot(host, 0),
  [EntityType.sheep]: (host) => new Sheep(host),
  [EntityType.wolf]: (host) => new Wolf(host),
  [EntityType.zombie]: (host) => new Zombie(host),
  [EntityType.deathWaker]: (host) => new DeathWaker(host),
  [EntityType.homely]: (host) => new Homely(host),
  [EntityType.trader]: (host) => new Trader(host),
  [EntityType.child]: (host) => new Child(host),
  [EntityType.bully]: (host) => new Bully(host),
  [EntityType.soldier]: (host) => new Soldier(host),
} satisfies Record<Exclude<EntityType, typeof EntityType.player>, Create>;

/** Builds an entity, unplaced, or returns null if its type is not in here. */
export function createEntity(
  type: EntityType,
  host: EntityHost,
): Entity | null {
  return CREATE[type]?.(host) ?? null;
}
