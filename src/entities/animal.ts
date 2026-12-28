import { Sentient } from "./sentient.ts";

/**
 * A non-humanoid creature. Uses the vector field for pathing (inherited),
 * has no speech at all, and renders with the `animal` client prototype.
 *
 * The plainest of the three sentient kinds: `Undead` adds a voice it cannot
 * hear with, and `Person` adds both halves of one plus A* pathing. An animal
 * is what is left when you take those away, which is why it is empty.
 */
export abstract class Animal extends Sentient {}
