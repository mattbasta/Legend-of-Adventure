import type { WorldSound } from "../shared/worldSounds.ts";

/** Of no one in particular. Where each belongs is in `places.ts`. */
export const AMBIENT_SOUNDS = ["bird", "drip", "moan", "stones"] as const;
export type AmbientSound = (typeof AMBIENT_SOUNDS)[number];

/** Of a foot on the ground. Where each belongs is in `places.ts`, too. */
export const STEP_SOUNDS = ["step_grass", "step_stone", "step_wood"] as const;
export type StepSound = (typeof STEP_SOUNDS)[number];

/** Not in the world at all, so without an echo or a distance. */
export const OUR_SOUNDS = [
  "heartbeat",
  "inventory_back",
  "inventory_forward",
] as const;
export type OurSound = (typeof OUR_SOUNDS)[number];

/** Played by the client itself, and heard by nobody else. */
export const PRIVATE_SOUNDS = [
  ...AMBIENT_SOUNDS,
  ...STEP_SOUNDS,
  ...OUR_SOUNDS,
] as const;

export type SoundName = WorldSound | (typeof PRIVATE_SOUNDS)[number];

/**
 * Every sound there is, by name, and when it plays. They are made from the patches
 * in `synth/patches.json`; see `/editor/sounds`. Those the server announces are
 * heard by everyone near enough, and are in `src/shared/worldSounds.ts` too.
 */
export const SOUNDS: Record<SoundName, string> = {
  weapon_swing:
    "A player or a soldier swings a weapon, whether or not it hits.",
  hit_grunt: "A person gets hurt, or our own player dies.",
  sheep_hurt: "A sheep gets hurt.",
  wolf_hurt: "A wolf gets hurt.",
  zombie_hurt: "A zombie gets hurt.",
  zombie_attack: "A zombie strikes at somebody.",
  death_waker_hurt: "A death waker gets hurt.",
  death_waker_summon: "A death waker shakes, and then raises zombies.",
  death_waker_gurgle: "A death waker, every now and then.",
  bleat: "A sheep, every now and then.",
  wolf_howl: "A wolf, every now and then.",
  eat: "A player eats something.",
  potion: "A player drinks a potion.",
  item_pickup: "A player picks an item up.",
  item_drop: "A player drops an item.",
  door: "A player goes into or out of a house or a shop.",
  portal: "A player goes into, through or out of a dungeon.",
  chest_smash: "A chest or a wooden pot breaks.",
  pot_smash: "A clay pot breaks.",
  inventory_forward: "You turn the inventory forward (K).",
  inventory_back: "You turn the inventory backward (J).",
  heartbeat: "Your health is low.",
  bird: "Now and then in a field.",
  drip: "Now and then in a dungeon.",
  stones: "Now and then in a dungeon, a way off.",
  moan: "Once in a while in a dungeon, far off.",
  step_grass: "Somebody walks in a field.",
  step_stone: "Somebody walks in a dungeon.",
  step_wood: "Somebody walks in a house or a shop.",
};

export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];
