import { EntityType } from "../shared/entityType.ts";
import type { Heading } from "../shared/messages.ts";
import type { Tweak } from "./synth/patch.ts";

/** What is on a foot, as what it does to the sound of the ground. */
export const FOOTWEAR = {
  shoes: {},
  /** With hard heels. */
  boots: { bright: 0.5, length: 0.1, level: -1.5 },
  bare: { pitch: -2, bright: -0.7, length: 0.25, level: -1 },
  paws: { bright: -0.8, length: -0.3, level: -2 },
  hooves: { pitch: 7, bright: 0.8, length: -0.35 },
} as const satisfies Record<string, Tweak>;
export type Footwear = keyof typeof FOOTWEAR;

export interface Footsteps {
  /** How heavy they are, from 0 to 1, where 0.5 is a grown-up. */
  heft: number;
  /** How many there are in a second of walking. */
  cadence: number;
  footwear: Footwear;
}

/** How everybody walks. Whoever is not in here does so without a sound. */
export const FOOTSTEPS: { [type in EntityType]?: Footsteps } = {
  // Every other time that a foot comes down on the screen.
  [EntityType.player]: { heft: 0.5, cadence: 2.8, footwear: "shoes" },

  [EntityType.homely]: { heft: 0.35, cadence: 1.3, footwear: "shoes" },
  [EntityType.trader]: { heft: 0.55, cadence: 2, footwear: "shoes" },
  [EntityType.child]: { heft: 0.15, cadence: 3.2, footwear: "shoes" },
  [EntityType.bully]: { heft: 0.65, cadence: 2, footwear: "boots" },
  [EntityType.soldier]: { heft: 0.8, cadence: 2.5, footwear: "boots" },

  [EntityType.zombie]: { heft: 0.7, cadence: 1.7, footwear: "bare" },
  [EntityType.deathWaker]: { heft: 1, cadence: 1.3, footwear: "bare" },

  // On four legs each.
  [EntityType.wolf]: { heft: 0.4, cadence: 3.6, footwear: "paws" },
  // Once for each hop; see `sheepBounce`.
  [EntityType.sheep]: { heft: 0.25, cadence: 4, footwear: "hooves" },
};

/** How much of a step is already done when somebody starts to walk. */
const READY = 0.7;

export interface Walker {
  type: EntityType;
  velocity: Heading;
}

/** Keeps count of how far along everybody is with their next step. */
export class Strides {
  /** From 0, when a foot comes down, to 1, when the next one does. */
  private readonly progress = new WeakMap<Walker, number>();
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** Goes on by `ms`, and gives those who have just put a foot down. */
  *tick<W extends Walker>(
    ms: number,
    walkers: Iterable<W>,
  ): Generator<[walker: W, footsteps: Footsteps]> {
    for (const walker of walkers) {
      const footsteps = FOOTSTEPS[walker.type];
      if (!footsteps) continue;
      // Those we meet on their way are not all in step with each other.
      const before = this.progress.get(walker) ?? this.random() * READY;
      let progress = before + (ms / 1000) * footsteps.cadence;
      const [x, y] = walker.velocity;
      if (!x && !y) {
        // Standing still only gets a foot ready, and never puts it down. So nobody
        // can take more steps by stopping in between.
        progress = Math.max(Math.min(progress, READY), before);
      } else if (progress >= 1) {
        progress %= 1;
        yield [walker, footsteps];
      }
      this.progress.set(walker, progress);
    }
  }
}
