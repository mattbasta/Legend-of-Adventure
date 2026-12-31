import type { WorldSound } from "../shared/worldSounds.ts";

/**
 * Every sound there is, by name, and the beeps that stand in for each until
 * somebody records it: a list of notes, in hertz.
 *
 * To replace a placeholder, put a file with the sound's name in `www/sounds/`,
 * such as `eat.mp3`, and reload. Nothing here has to change. If there are
 * several, `eat0.mp3`, `eat1.mp3` and so on, each play picks one at random.
 * What the sounds should be like is in docs/sounds.md.
 */

type Notes = readonly number[];

/** Announced by the server, and heard by everyone near enough. */
const WORLD: Record<WorldSound, Notes> = {
  /** A sheep, every now and then. */
  bleat: [392, 330, 392, 330],
  /** A chest or a wooden pot breaks. */
  chest_smash: [330, 165, 110],
  /** A player goes into or out of a house or a shop. */
  door: [220, 0, 294],
  /** A player eats something. */
  eat: [262, 0, 262, 0, 262],
  /** Anybody gets hurt, or our own player dies. */
  hit_grunt: [147, 110],
  /** A player drops an item. */
  item_drop: [587, 294],
  /** A player picks an item up. */
  item_pickup: [587, 880],
  /** A player goes into, through or out of a dungeon. */
  portal: [220, 330, 440, 660, 880],
  /** A clay pot breaks. */
  pot_smash: [988, 494, 247],
  /** A player drinks a potion. */
  potion: [330, 392, 330, 392, 494],
  /** A player or a soldier swings a weapon, whether or not it hits. */
  weapon_swing: [784, 523, 349],
  /** A wolf, every now and then. */
  wolf_howl: [294, 440, 440, 440, 294],
  /** A zombie strikes at somebody. */
  zombie_attack: [139, 185, 139],
  /** A zombie, every now and then. */
  zombie_groan: [110, 98, 87, 82],
};

/** Played by the client itself, and heard by nobody else. */
const PRIVATE = {
  /** We turn the inventory backward (J). */
  inventory_back: [1175, 988],
  /** We turn the inventory forward (K). */
  inventory_forward: [988, 1175],
} satisfies Record<string, Notes>;

export const PLACEHOLDERS = { ...WORLD, ...PRIVATE };

export type SoundName = keyof typeof PLACEHOLDERS;
export const SOUND_NAMES = Object.keys(PLACEHOLDERS) as SoundName[];

/** Best first, for a sound that comes in more than one of them. */
const FORMATS = ["mp3", "ogg", "m4a", "wav"];

/** Splits `weapon_swing2.mp3` into a name, a variant and a format. */
const FILE_NAME = /^([a-z_]+)(\d*)\.([a-z0-9]+)$/;

/** Which sound a file in `www/sounds/` is for, or null if it is for none. */
export function parseFileName(file: string) {
  const [, name, variant, format] = FILE_NAME.exec(file) ?? [];
  if (!name || !Object.hasOwn(PLACEHOLDERS, name)) return null;
  if (!format || !FORMATS.includes(format)) return null;
  return { name: name as SoundName, variant: variant!, format };
}

/**
 * Where to get a sound, going by the files there are: for each of its variants,
 * the URLs to try in turn. Empty if there is nothing but the placeholder.
 */
export function soundUrls(name: SoundName, files: string[]): string[][] {
  const variants = new Map<string, string[]>();
  for (const format of FORMATS) {
    for (const file of files) {
      const parsed = parseFileName(file);
      if (parsed?.name !== name || parsed.format !== format) continue;
      const urls = variants.get(parsed.variant) ?? [];
      variants.set(parsed.variant, [...urls, `/static/sounds/${file}`]);
    }
  }
  return [...variants.values()];
}
