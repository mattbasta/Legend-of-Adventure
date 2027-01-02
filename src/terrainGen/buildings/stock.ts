// What the chests and pots of a house or a shop have in them.
//
// `range(min, max)` stops short of `max`.

import type * as rng from "../../rng.ts";
import { EntityType } from "../../types.ts";
import type { ChestContents, PotContents } from "../canvas.ts";

const CHEST_MIN_ITEMS = 1;
const CHEST_MAX_ITEMS = 9;

// Each out of 10.
const SWORD_ODDS = 2;
const POTION_ODDS = 2;
const POT_EMPTY_ODDS = 2;
const POT_GUARD_ODDS = 1;

const SWORD_MAX_LEVEL = 9;
const POTIONS = 10;
const FOODS = 9;

/**
 * Every sword that has a picture. `spite`, `ether` and `ancie` are prefixes
 * too, and go in here once they are drawn: until then nobody could see one.
 */
const SWORD_PREFIXES = [
  "plain",
  "forged",
  "sharp",
  "broad",
  "old",
  "leg",
  "fla",
  "agile",
  "bane",
  "ench",
  "evil",
] as const;

const prefix = (r: rng.RNG) =>
  SWORD_PREFIXES[r.range(0, SWORD_PREFIXES.length)]!;

/** A potion now and then, and otherwise something to eat. */
const potionOrFood = (r: rng.RNG) =>
  r.range(0, 10) < POTION_ODDS
    ? `p${r.range(0, POTIONS)}`
    : `f${r.range(0, FOODS)}`;

export function chestContents(r: rng.RNG): ChestContents {
  const holds: string[] = [];
  const items = r.range(CHEST_MIN_ITEMS, CHEST_MAX_ITEMS + 1);
  for (let i = 0; i < items; i++) {
    holds.push(
      r.range(0, 10) < SWORD_ODDS
        ? `wsw.${prefix(r)}.${r.range(1, SWORD_MAX_LEVEL + 1)}`
        : potionOrFood(r),
    );
  }
  return { holds };
}

/**
 * What a pot hides, if anything: now and then a soldier, who jumps out. A
 * sword from a pot can be of level 0, which one from a chest cannot.
 */
export function potSecret(r: rng.RNG): PotContents["hides"] {
  if (r.range(0, 10) < POT_EMPTY_ODDS) {
    return null;
  }
  if (r.range(0, 10) < POT_GUARD_ODDS) {
    return { ambush: EntityType.soldier };
  }
  if (r.range(0, 10) < SWORD_ODDS) {
    return { item: `wsw.${prefix(r)}.${r.range(0, SWORD_MAX_LEVEL + 1)}` };
  }
  return { item: potionOrFood(r) };
}
