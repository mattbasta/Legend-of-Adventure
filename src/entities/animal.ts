import { Sentient } from "./sentient.ts";

/**
 * A non-humanoid creature. Uses the vector field for pathing (inherited),
 * has no speech, and renders with the `animal` client prototype.
 *
 * `Undead` and `Person` are the two siblings still to come; Person adds
 * Speech and swaps in A* pathing.
 */
export abstract class Animal extends Sentient {}
