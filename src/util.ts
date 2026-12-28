import { distanceBetween, type Point } from "./geometry.ts";
import type { RNG } from "./rng.ts";

/**
 * Asserts that a value cannot occur, which makes a `switch` exhaustive: if a
 * new variant is added, the `default` branch stops compiling.
 */
export function absurd(value: never): never {
  throw new Error(`Unreachable value: ${JSON.stringify(value)}`);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(value, min));
}

/** Picks one of `options` at random, or returns `options` if it is not a list. */
export function pickOne<T>(options: T | readonly T[], rng: RNG): T {
  if (!Array.isArray(options)) {
    return options as T;
  }
  const list = options as readonly T[];
  if (list.length === 0) {
    throw new Error("pickOne called with an empty list");
  }
  return list[(rng.uniform() * list.length) | 0]!;
}

/** The closest of `candidates` to `origin`, or undefined if there are none. */
export function nearestTo<T extends Point>(
  origin: Point,
  candidates: readonly T[],
): T | undefined {
  let best: T | undefined;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = distanceBetween(candidate, origin);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}
