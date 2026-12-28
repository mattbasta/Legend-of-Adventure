import type { Point } from "../../types.ts";
import type { PathingContext } from "./pathing.ts";

// A* in brief: keep a list of tiles we know how to reach but have not looked
// around from yet (the "open" list). Repeatedly take the most promising one,
// look at its neighbours, and add those to the list. "Most promising" means
// the lowest g + h: what it cost to get there, plus a guess at what is left.
// The first time the goal comes off the list, we have the shortest route.

/** Movement costs. 14 is ten times the square root of two, near enough. */
const STRAIGHT_COST = 10;
const DIAGONAL_COST = 14;

/**
 * How many more tiles a decision may examine.
 *
 * Shared by every search that one decision makes, so the cap is on the
 * decision and not on each path it considers.
 */
export interface SearchBudget {
  remaining: number;
}

/**
 * A tile, reached by one particular route.
 *
 * `g` and `h` are the conventional A* names, and their sum is the estimated
 * length of the whole trip through this tile.
 */
interface Node {
  readonly x: number;
  readonly y: number;
  /** What the route here cost. */
  readonly g: number;
  /** Estimated cost from here to the goal. */
  readonly h: number;
  /** The tile we came from, or null for the starting tile. */
  readonly parent: Node | null;
}

/**
 * The cheapest conceivable cost between two tiles, were nothing in the way.
 *
 * The Go original used the straight-line distance in tiles while charging 10
 * per tile walked, so its estimate was a tenth of the size it should have
 * been and the search flooded outward in every direction. In the same units
 * as the costs it finds equally short routes and examines far fewer tiles,
 * which is what makes a tight budget workable.
 */
function estimate(x: number, y: number, goal: Point): number {
  const dx = Math.abs(goal.x - x);
  const dy = Math.abs(goal.y - y);
  // Go diagonally until in line with the goal, then straight. That is
  // max(dx, dy) steps in total, of which min(dx, dy) are diagonal and cost
  // the extra 4. For example, 5 across and 2 down is 5 * 10 + 2 * 4 = 58.
  return (
    STRAIGHT_COST * Math.max(dx, dy) +
    (DIAGONAL_COST - STRAIGHT_COST) * Math.min(dx, dy)
  );
}

/** Lowest total first; among equals, whichever is closer to the goal. */
function precedes(a: Node, b: Node): boolean {
  const difference = a.g + a.h - (b.g + b.h);
  return difference === 0 ? a.h < b.h : difference < 0;
}

/**
 * The tiles still to look around from, cheapest first.
 *
 * A binary min-heap: a tree in which no child comes before its parent, so
 * the best node is always at the root. Only that much order is maintained,
 * which makes adding and removing much cheaper than keeping a sorted list.
 *
 * The tree is stored flat, level by level. The children of index `i` are at
 * `2i + 1` and `2i + 2`, so its parent is at `(i - 1) / 2`, rounded down.
 */
class OpenList {
  private readonly nodes: Node[] = [];

  push(node: Node): void {
    const { nodes } = this;
    // Open a gap at the bottom of the tree, then move the gap up, pulling
    // parents down into it, until `node` belongs there.
    let i = nodes.length;
    nodes.push(node);
    while (i > 0) {
      // `>> 1` halves and rounds down.
      const parent = (i - 1) >> 1;
      if (!precedes(node, nodes[parent]!)) {
        break;
      }
      nodes[i] = nodes[parent]!;
      i = parent;
    }
    nodes[i] = node;
  }

  pop(): Node | undefined {
    const { nodes } = this;
    const top = nodes[0];
    const last = nodes.pop();
    // There were no nodes, or just the one we are returning.
    if (last === undefined || nodes.length === 0) {
      return top;
    }
    // Taking the root leaves a gap there, and the last node needs a new home.
    // Move the gap down, pulling the better child up into it each time, until
    // `last` belongs there.
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      // No children: the gap has reached the bottom.
      if (child >= nodes.length) {
        break;
      }
      // Compare against whichever child is better, if there are two.
      if (
        child + 1 < nodes.length &&
        precedes(nodes[child + 1]!, nodes[child]!)
      ) {
        child++;
      }
      if (!precedes(nodes[child]!, last)) {
        break;
      }
      nodes[i] = nodes[child]!;
      i = child;
    }
    nodes[i] = last;
    return top;
  }
}

/** The route that led to `end`, in walking order. */
function trace(end: Node): readonly Point[] {
  // Each node only knows where it came from, so this collects the route
  // backwards, from the goal to the start.
  const route: Point[] = [];
  for (let node: Node | null = end; node; node = node.parent) {
    route.push({ x: node.x, y: node.y });
  }
  return route.reverse();
}

/**
 * The shortest walkable route between two whole-tile positions, both ends
 * included, or null if there is none or the budget ran out looking.
 *
 * Ported from `PathAStar` in legacy/entities/astar.go. Besides the estimate
 * above, one bug is not carried over: on finding a cheaper way to a tile the
 * original changed the tile's parent but left its old cost in place.
 */
export function findPath(
  { hitmap, width, height }: PathingContext,
  from: Point,
  to: Point,
  budget: SearchBudget,
): readonly Point[] | null {
  // Whether an entity our size could stand here. This also rejects anything
  // outside the region, so the search needs no bounds checks of its own.
  const fits = (x: number, y: number) => hitmap.fits(x, y, width, height);

  // Without this, discovering that a goal is inside a wall would cost the
  // whole budget.
  if (!fits(to.x, to.y)) {
    return null;
  }

  // Sets and maps compare objects by identity, so give every tile a number.
  const keyOf = (x: number, y: number) => y * hitmap.width + x;
  // Tiles we have finished with: the shortest way to each is settled.
  const closed = new Set<number>();
  // The lowest cost found so far for each tile we know how to reach.
  const cheapest = new Map<number, number>([[keyOf(from.x, from.y), 0]]);
  // Tiles to look around from next. To begin with, only where we stand.
  const open = new OpenList();
  open.push({
    x: from.x,
    y: from.y,
    g: 0,
    h: estimate(from.x, from.y, to),
    parent: null,
  });

  while (budget.remaining > 0) {
    const current = open.pop();
    // Everywhere we can get to has been examined, and the goal was not there.
    if (!current) {
      return null;
    }
    const { x, y } = current;
    // The check is made here, and not when the goal is first added below,
    // because a cheaper way to it might still have turned up in between.
    if (x === to.x && y === to.y) {
      return trace(current);
    }
    // A tile is pushed again whenever a cheaper way to it turns up, so stale
    // entries surface later and are skipped here.
    const key = keyOf(x, y);
    if (closed.has(key)) {
      continue;
    }
    closed.add(key);
    budget.remaining--;

    // Look at the 3x3 block around this tile. The middle of it is the tile
    // itself, which was closed just above and so gets skipped.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nextKey = keyOf(x + dx, y + dy);
        if (closed.has(nextKey) || !fits(x + dx, y + dy)) {
          continue;
        }
        const diagonal = dx !== 0 && dy !== 0;
        // Don't cut corners: a diagonal step brushes past the two tiles on
        // either side of it, so both of those have to be open as well.
        if (diagonal && !(fits(x + dx, y) && fits(x, y + dy))) {
          continue;
        }
        const g = current.g + (diagonal ? DIAGONAL_COST : STRAIGHT_COST);
        // Skip it if we already know a way there that is at least as good. A
        // tile we have never seen counts as infinitely expensive.
        if (g >= (cheapest.get(nextKey) ?? Infinity)) {
          continue;
        }
        cheapest.set(nextKey, g);
        open.push({
          x: x + dx,
          y: y + dy,
          g,
          h: estimate(x + dx, y + dy, to),
          parent: current,
        });
      }
    }
  }
  // Out of budget. There may be a route, but finding it would take too long.
  return null;
}
