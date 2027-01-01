import type { Point } from "../geometry.ts";

export const WEAPONS: Record<string, number> = {
  sw: 0,
  bo: 1,
  ma: 2,
  ax: 3,
  ha: 4,
  st: 5,
};

/** How heavy each kind is to swing, from 0 to 1. Only for how it sounds. */
export const WEAPON_WEIGHTS: Record<string, number> = {
  bo: 0.1,
  st: 0.3,
  sw: 0.5,
  ma: 0.75,
  ax: 0.85,
  ha: 1,
};

export const WEAPON_RAW_PREFIXES = [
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
  "spite",
  "ether",
  "ancie",
];

export const WEAPON_PREFIXES: Record<string, number> = {
  plain: 0,
  forged: 1,
  sharp: 2,
  broad: 3,
  old: 4,
  leg: 5,
  fla: 6,
  agile: 7,
  bane: 8,
  ench: 9,
  evil: 10,
  spite: 11,
  ether: 12,
  ancie: 13,
};

// How far outside an entity's hitbox an attack still lands.
export const ATTACK_WIGGLE_ROOM: Point = { x: 0.5, y: 0.5 };

// How far away an entity notices other entities' movement (in tiles).
export const ENTITY_VISION = 20;

// How close something has to be before it is worth running from, and how far
// a fleeing entity has to get before it stops. Shared by the behaviour and by
// the dispositions that react on sight, so the two cannot drift apart and
// leave an entity flapping between fleeing and idle.
export const FLEE_DISTANCE = 15;

// How close an entity has to be to land a blow.
export const HURT_DISTANCE = 1;

/**
 * Weapons that only ever exist in somebody's hands.
 *
 * They are named in the blows they strike and nowhere else. "sp" is not one
 * of the `WEAPONS` kinds, so `checkItemCode` refuses every one of these: they
 * cannot be dropped, put in a chest, or handed out with `/giv`. All of them
 * start with this.
 */
export const CREATURE_WEAPON_PREFIX = "wsp.";
export const SOLDIER_WEAPON = "wsp.soldier";
/** What the bully has instead of a real weapon. Does no damage at all. */
export const TICKLING_FINGERS = "wsp.tickle";
/**
 * What wolves and zombies fight with. Neither hurts any more than bare hands
 * would. They are how one of a pack can tell the blows of the others apart: see
 * `packLeeway`.
 */
export const FANGS = "wsp.fangs";
export const CLAWS = "wsp.claws";
