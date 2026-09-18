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

export const IDLE: Mood = { kind: "idle" };
export const FLEEING: Mood = { kind: "fleeing" };

export const chasing = (target: EntityId): Mood => ({
  kind: "chasing",
  target,
});
export const wandering = (step: Step): Mood => ({ kind: "wandering", step });
