import type { WorldSound } from "../shared/worldSounds.ts";

/**
 * Every sound there is, by name, and when it plays. Those the server announces
 * are heard by everyone near enough, and are in `src/shared/worldSounds.ts` too.
 */

/** Voices, which the synthesizer cannot do yet. They are in `www/sounds/`. */
export const RECORDED = {
  bleat: "A sheep, every now and then.",
  hit_grunt: "Anybody gets hurt, or our own player dies.",
  wolf_howl: "A wolf, every now and then.",
  zombie_attack: "A zombie strikes at somebody.",
  zombie_groan: "A zombie, every now and then.",
} satisfies { [name in WorldSound]?: string };

export type RecordedSound = keyof typeof RECORDED;
export const RECORDED_NAMES = Object.keys(RECORDED) as RecordedSound[];

/** Played by the client itself, and heard by nobody else. */
export const PRIVATE_SOUNDS = ["inventory_back", "inventory_forward"] as const;
type PrivateSound = (typeof PRIVATE_SOUNDS)[number];

/** Made from the patches in `synth/patches.json`; see `/editor/sounds`. */
export const SYNTHESIZED: Record<
  Exclude<WorldSound, RecordedSound> | PrivateSound,
  string
> = {
  weapon_swing:
    "A player or a soldier swings a weapon, whether or not it hits.",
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
};

export type SynthesizedSound = keyof typeof SYNTHESIZED;
export const SYNTHESIZED_NAMES = Object.keys(SYNTHESIZED) as SynthesizedSound[];

export type SoundName = RecordedSound | SynthesizedSound;

export const isRecorded = (name: string): name is RecordedSound =>
  Object.hasOwn(RECORDED, name);

/** Best first, for a sound that comes in more than one of them. */
const FORMATS = ["mp3", "ogg", "m4a", "wav"];

/** Splits `hit_grunt2.mp3` into a name, a variant and a format. */
const FILE_NAME = /^([a-z_]+)(\d*)\.([a-z0-9]+)$/;

/** Which sound a file in `www/sounds/` is for, or null if it is for none. */
export function parseFileName(file: string) {
  const [, name, variant, format] = FILE_NAME.exec(file) ?? [];
  if (!name || !isRecorded(name)) return null;
  if (!format || !FORMATS.includes(format)) return null;
  return { name, variant: variant!, format };
}

/**
 * Where to get a recording, going by the files there are: for each of its
 * variants, the URLs to try in turn.
 */
export function soundUrls(name: RecordedSound, files: string[]): string[][] {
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
