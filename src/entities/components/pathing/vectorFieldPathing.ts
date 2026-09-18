import type { Point, Step } from "../../types.ts";
import { Pathing, type PathingContext } from "./pathing.ts";

/**
 * Attractor/repeller vector field over the walkable neighbours.
 *
 * Sums every staged repeller, so fleeing several threats at once already
 * works here — it is only A* that struggles with multiple things to avoid.
 *
 * TODO: port from src/entities/npc/pathing.ts, which already implements the
 * staging, direction bucketing and repeller summing against a Hitmap. It
 * needs a hitmap reference, which arrives with the region wiring.
 */
export class VectorFieldPathing extends Pathing {
  override toward(_self: PathingContext, _target: Point): Step | null {
    throw new Error("TODO: port from npc/pathing.ts");
  }

  override away(
    _self: PathingContext,
    _threats: readonly Point[],
  ): Step | null {
    throw new Error("TODO: port from npc/pathing.ts");
  }

  override wander(_self: PathingContext): Step | null {
    throw new Error("TODO: port from npc/pathing.ts");
  }

  override stepIsOpen(_self: PathingContext, _step: Step): boolean {
    throw new Error("TODO: port from npc/pathing.ts");
  }
}
