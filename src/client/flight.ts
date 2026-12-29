interface Point {
  x: number;
  y: number;
}

/** How long a dropped item is in the air. */
export const FLIGHT_MS = 350;

/** How high it goes on the way, in tiles. */
const FLIGHT_HEIGHT = 0.6;

/**
 * How far from its landing spot to draw something that is `ms` into its flight
 * there, in tiles. It lands at `to` and stays: from then on that is nothing.
 */
export function flightOffset(from: Point, to: Point, ms: number): Point {
  const progress = Math.min(Math.max(ms / FLIGHT_MS, 0), 1);
  if (progress === 1) return { x: 0, y: 0 };
  const left = 1 - progress;
  const height = 4 * FLIGHT_HEIGHT * progress * left;
  return {
    x: (from.x - to.x) * left,
    y: (from.y - to.y) * left - height,
  };
}
