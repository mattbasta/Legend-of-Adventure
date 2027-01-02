import { clamp } from "../shared/clamp.ts";

const HEARTS = 10;
/** How much health a heart is worth. */
const WORTH = 10;
/** The last picture in `hearts.png`, which is a full one. The first is empty. */
const FULL = 9;

/** Which picture each of the hearts is, from the left. */
export const heartFrames = (health: number): number[] =>
  Array.from({ length: HEARTS }, (_, i) =>
    clamp(Math.round(((health - i * WORTH) / WORTH) * FULL), 0, FULL),
  );
