/**
 * Every sound the server can announce, for whoever is near enough to hear it.
 * What each of them is for is in docs/sounds.md, and `src/client/soundTable.ts`
 * has to have an entry for each.
 *
 * In a file of its own for the same reason as LOCAL_EID.
 */
export const WORLD_SOUNDS = [
  "bleat",
  "chest_smash",
  "death_waker_gurgle",
  "death_waker_hurt",
  "death_waker_summon",
  "door",
  "eat",
  "hit_grunt",
  "item_drop",
  "item_pickup",
  "portal",
  "pot_smash",
  "potion",
  "sheep_hurt",
  "weapon_swing",
  "wolf_howl",
  "wolf_hurt",
  "zombie_attack",
  "zombie_groan",
  "zombie_hurt",
] as const;

export type WorldSound = (typeof WORLD_SOUNDS)[number];
