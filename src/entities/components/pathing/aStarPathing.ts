import type { Point, Step } from "../../types.ts";
import { Pathing, type PathingContext } from "./pathing.ts";

/**
 * Full A* over the hitmap, with path memory.
 *
 * What people get instead of the vector field: `npc.js` swapped direction
 * finding to `pathToBestTile()` whenever it was not merely wandering, which
 * is what lets a soldier walk around a building rather than into it.
 *
 * TODO (phase 6): port `PathAStar` from legacy/entities/astar.go and the
 * `pathToBestTile` half of legacy/entities/pathing.go, including `lastPath`
 * memory and the path-following half of `isDirectionOk`. Tuning constants are
 * the ASTAR_* block in legacy/entities/constants.go. The Python original also
 * has an implementation if the Go one reads badly.
 *
 * Multi-threat avoidance is the known gap: `away` will degrade to avoiding
 * the nearest threat, where the vector field handles all of them. See
 * docs/entity-system.md.
 */
export class AStarPathing extends Pathing {
  override toward(_self: PathingContext, _target: Point): Step | null {
    throw new Error("TODO (phase 6): port PathAStar from legacy/");
  }

  override away(
    _self: PathingContext,
    _threats: readonly Point[],
  ): Step | null {
    throw new Error("TODO (phase 6): port PathAStar from legacy/");
  }

  override wander(_self: PathingContext): Step | null {
    throw new Error("TODO (phase 6): port PathAStar from legacy/");
  }

  override stepIsOpen(_self: PathingContext, _step: Step): boolean {
    throw new Error("TODO (phase 6): port PathAStar from legacy/");
  }

  override forget(): void {
    // TODO: clear lastPath.
  }
}
