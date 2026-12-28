import type { EntityId, Step } from "../types.ts";

/**
 * What an entity is currently up to.
 *
 * A discriminated union rather than a set of flags, so every place that acts
 * on it can be made exhaustive with `absurd()`.
 */
export type Mood =
  | { readonly kind: "idle" }
  | { readonly kind: "wandering"; readonly step: Step }
  | { readonly kind: "chasing"; readonly target: EntityId }
  | { readonly kind: "fleeing" };

/**
 * The only moods another entity can provoke.
 *
 * Drifting and standing still are things an entity decides on its own, never
 * things it decides *about* someone, so a Disposition returns this narrower
 * type — which leaves the switches that consume one with exactly two arms.
 */
export type Reaction = Extract<Mood, { kind: "chasing" | "fleeing" }>;

export const IDLE: Mood = { kind: "idle" };

/**
 * Fleeing names no target: who we are running from lives in Attention, which
 * is a set, so a child cornered by two bullies runs from both at once.
 */
export const FLEEING: Reaction = { kind: "fleeing" };

export const chasing = (target: EntityId): Reaction => ({
  kind: "chasing",
  target,
});
export const wandering = (step: Step): Mood => ({ kind: "wandering", step });
