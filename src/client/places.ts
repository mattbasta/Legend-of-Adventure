import type { RegionType } from "../shared/regionType.ts";
import type { AmbientSound } from "./soundTable.ts";

/** Somewhere from the first to the second, and different each time. */
type Between = readonly [least: number, most: number];

export interface Echo {
  /** How long it takes to die away. */
  seconds: number;
  /** How long it takes to come back from the nearest wall, in seconds. */
  delay: number;
  /** What is above this is lost on the walls, in hertz. */
  low: number;
  /** How loud it is next to the sound itself. */
  level: number;
}

/** Noise that is always there, such as the wind. */
export interface Bed {
  /** Around which pitch it is, in hertz, and how closely. */
  pitch: number;
  closeness: number;
  level: number;
  /** How much it comes and goes, from 0 to 1. */
  sway: number;
}

export interface Occasion {
  sound: AmbientSound;
  /** How long until the next time, in seconds. */
  every: Between;
  /** How far away, in tiles. In which direction is up to chance. */
  distance: Between;
}

/** What a kind of region sounds like. */
export interface Place {
  echo: Echo | null;
  /** The same music everywhere, and what is left of it here. `low` is in hertz. */
  music: { level: number; low: number };
  bed: Bed;
  nowAndThen: readonly Occasion[];
}

/** Small, and full of wood. The music and the birds are out in the street. */
const INDOORS: Place = {
  echo: { seconds: 0.45, delay: 0.005, low: 3500, level: 1.1 },
  music: { level: 1, low: 500 },
  bed: { pitch: 180, closeness: 0.7, level: 0.05, sway: 0.7 },
  nowAndThen: [
    { sound: "creak", every: [12, 40], distance: [2, 7] },
    { sound: "bird", every: [15, 45], distance: [18, 22] },
  ],
};

export const PLACES: Record<RegionType, Place> = {
  field: {
    echo: null,
    music: { level: 1, low: 20_000 },
    bed: { pitch: 450, closeness: 0.5, level: 0.035, sway: 0.9 },
    nowAndThen: [
      { sound: "bird", every: [5, 20], distance: [5, 18] },
      { sound: "gust", every: [25, 60], distance: [0, 8] },
    ],
  },
  house: INDOORS,
  shop: {
    ...INDOORS,
    nowAndThen: [
      ...INDOORS.nowAndThen,
      { sound: "clink", every: [8, 30], distance: [2, 7] },
    ],
  },
  dungeon: {
    echo: { seconds: 1.8, delay: 0.025, low: 2400, level: 0.7 },
    music: { level: 1.4, low: 170 },
    bed: { pitch: 110, closeness: 0.8, level: 0.2, sway: 0.5 },
    nowAndThen: [
      { sound: "drip", every: [2, 9], distance: [3, 16] },
      { sound: "stones", every: [25, 80], distance: [8, 18] },
      { sound: "moan", every: [40, 120], distance: [17, 22] },
    ],
  },
};
