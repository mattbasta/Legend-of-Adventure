import { EntityType } from "./shared/entityType.ts";

export { EntityType };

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
