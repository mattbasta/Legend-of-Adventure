import { clamp } from "../shared/clamp.ts";

/** Background music; each has an ogg and an mp3 in `www/music/`. */
export const LOOPS = ["daylight"] as const;

export type LoopName = (typeof LOOPS)[number];

/** The ogg comes first because it loops without a gap. */
export const loopUrls = (name: string) => [
  `/static/music/${name}.ogg`,
  `/static/music/${name}.mp3`,
];

/** The player sets a volume to a whole number from 0 up to this. */
export const LOUDEST = 10;
/** Where it is until they do. Everything is made to sound right like that. */
const USUAL = 8;

/** What to multiply by for a volume. The steps sound about as large as another. */
export const gainAt = (volume: number) => (volume / USUAL) ** 2;

/** Reads a volume that the browser remembered, or didn't. */
export function parseVolume(text: string | null): number {
  const isVolume = text !== null && /^\d+$/.test(text);
  return isVolume && Number(text) <= LOUDEST ? Number(text) : USUAL;
}

/** How far away a sound can be heard, in tiles. */
const EARSHOT = 25;

/** How far to the side something has to be to come from that side only. */
const SIDE = 15;
/** Nothing is ever in only one ear, which is unpleasant with headphones. */
const MOST_PAN = 0.8;
/** What is above this is lost in the air at the edge of earshot, in hertz. */
const FAR_LOW = 1200;
const NEAR_LOW = 20_000;

/** How loud something is from `distance` tiles away, from 0 to 1. */
export function volumeAt(distance: number): number {
  return Math.max(1 - (distance / EARSHOT) ** 2, 0);
}

/** How a sound reaches the player. */
export interface Heard {
  volume: number;
  /** From -1, which is the left ear, to 1. */
  pan: number;
  /** What is above this has been lost on the way, in hertz. */
  low: number;
}

/** Right here, and as it is. */
export const HERE: Heard = { volume: 1, pan: 0, low: NEAR_LOW };

/**
 * How something sounds from `dx` tiles to the right and `dy` down. `reach` is how
 * much further than usual the player can hear. Null if that is not far enough.
 */
export function heardFrom(dx: number, dy: number, reach = 1): Heard | null {
  const distance = Math.hypot(dx, dy) / reach;
  const volume = volumeAt(distance);
  if (volume <= 0) return null;
  return {
    volume,
    pan: clamp(dx / SIDE, -1, 1) * MOST_PAN,
    low: NEAR_LOW * (FAR_LOW / NEAR_LOW) ** (distance / EARSHOT),
  };
}

const MOST_AT_ONCE = 24;
/** Two of the same any closer together only sound like a louder one. */
const SECONDS_APART = 0.04;

/** Keeps a crowd from being a roar. */
export class Crowd<Name> {
  private size = 0;
  private readonly last = new Map<Name, number>();

  /** Whether a sound may start at `now`, in seconds. If so, it has to `leave`. */
  enter(name: Name, now: number): boolean {
    const last = this.last.get(name) ?? -Infinity;
    if (this.size >= MOST_AT_ONCE || now - last < SECONDS_APART) return false;
    this.last.set(name, now);
    this.size++;
    return true;
  }

  leave(): void {
    this.size--;
  }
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
