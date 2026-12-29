/** Every sound effect; each has an mp3 in `www/sounds/`. */
export const SOUNDS = [
  "bleat",
  "chest_smash",
  "hit_grunt0",
  "hit_grunt1",
  "hit_grunt2",
  "hit_grunt3",
  "pot_smash",
  "potion0",
  "potion1",
  "wolf_howl",
  "zombie_attack",
  "zombie_groan",
] as const;

/** Background music; each has an ogg and an mp3 in `www/music/`. */
export const LOOPS = ["daylight"] as const;

export type LoopName = (typeof LOOPS)[number];

export const soundUrls = (name: string) => [`/static/sounds/${name}.mp3`];

/** The ogg comes first because it loops without a gap. */
export const loopUrls = (name: string) => [
  `/static/music/${name}.ogg`,
  `/static/music/${name}.mp3`,
];

/** How far away a sound can be heard, in tiles. */
const EARSHOT = 25;

/** How loud something is from `distance` tiles away, from 0 to 1. */
export function volumeAt(distance: number): number {
  return Math.max(1 - (distance / EARSHOT) ** 2, 0);
}

export interface LoopSwitchOptions<Name, Voice> {
  /** Starts a loop, or returns null if it cannot be played yet. */
  start(name: Name): Voice | null;
  stop(voice: Voice): void;
}

/**
 * Keeps the loop that was last asked for playing, and only that one. A loop
 * can be asked for before it has loaded or the browser allows sound; `update`
 * tries again.
 */
export class LoopSwitch<Name, Voice> {
  private readonly options: LoopSwitchOptions<Name, Voice>;
  private wanted: Name | null = null;
  private current: { name: Name; voice: Voice } | null = null;

  constructor(options: LoopSwitchOptions<Name, Voice>) {
    this.options = options;
  }

  play(name: Name): void {
    this.wanted = name;
    this.update();
  }

  update(): void {
    const name = this.wanted;
    if (name === null || this.current?.name === name) return;

    const voice = this.options.start(name);
    // Better the old loop than silence until the new one is ready.
    if (voice === null) return;
    if (this.current) this.options.stop(this.current.voice);
    this.current = { name, voice };
  }
}
