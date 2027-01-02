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
  "zombie_hurt",
] as const;

export type WorldSound = (typeof WORLD_SOUNDS)[number];

/** What a sound can be told about what happened, by the server or by the client. */
export type SoundArg = "weight" | "force";

/**
 * Which sounds can be told what. They say what happened, and not how it is to
 * sound: that is up to the sound itself.
 */
export const SOUND_ARGS = {
  weapon_swing: ["weight"],
  death_waker_hurt: ["force"],
  hit_grunt: ["force"],
  sheep_hurt: ["force"],
  wolf_hurt: ["force"],
  zombie_hurt: ["force"],
} as const satisfies { [sound in WorldSound]?: readonly SoundArg[] };

type SoundWithArgs = keyof typeof SOUND_ARGS;

/** From 0 to 1, where 0.5 is nothing special, and the same as not saying. */
export type SoundArgs<Name extends WorldSound = WorldSound> =
  Name extends SoundWithArgs
    ? { [arg in (typeof SOUND_ARGS)[Name][number]]?: number }
    : Record<never, never>;

/** Those of somebody who is hurt, and who can say how much. */
export type HurtSound = {
  [name in SoundWithArgs]: (typeof SOUND_ARGS)[name] extends readonly ["force"]
    ? name
    : never;
}[SoundWithArgs];
