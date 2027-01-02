import type { Heading } from "../shared/messages.ts";
import * as keys from "./keys.ts";
import { Stick } from "./stick.ts";

/** What the thumb pushes, for who plays without a keyboard. */
export const stick = new Stick();

/** Which way the player means to go, by the keys or else by the stick. */
export function getHeading(): Heading {
  const { leftArrow, rightArrow, upArrow, downArrow } = keys.keys;
  const x = leftArrow ? -1 : rightArrow ? 1 : 0;
  const y = upArrow ? -1 : downArrow ? 1 : 0;
  return x || y ? [x, y] : stick.heading;
}

/**
 * Lets go of everything that the player walks with, until they start anew. For
 * when it is not known whether they still hold it, or when going on would lead
 * somewhere else than they meant to go.
 */
export function letGo() {
  keys.releaseArrows();
  stick.letGo();
}
