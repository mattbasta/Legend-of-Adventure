import type { RegionMessage } from "./shared/messages.ts";

/**
 * What goes around in a region.
 *
 * Plain data, and no references to live objects, so that any of it could be
 * sent as it is.
 */

/**
 * Somebody struck a blow at a spot. Whoever is there works out the damage.
 *
 * Not a message, because clients are only told what came of it.
 */
export interface Attack {
  readonly type: "attack";
  readonly origin: string | null;
  readonly x: number;
  readonly y: number;
  /** An item code, or null for bare hands. */
  readonly weapon: string | null;
}

export type RegionEvent = RegionMessage | Attack;

/** An event before anybody has put their name to it. */
export type Unsigned<E extends RegionEvent> = E extends unknown
  ? Omit<E, "origin">
  : never;
