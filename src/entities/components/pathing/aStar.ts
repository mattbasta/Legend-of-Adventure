import type { Point } from "../../types.ts";
import type { PathingContext } from "./pathing.ts";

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

interface Node {
  readonly x: number;
  readonly y: number;
  /** Cost of the best known route here. */
  readonly g: number;
  /** Estimated cost from here to the goal. */
  readonly h: number;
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

/** A binary min-heap, because the open list is popped once per tile. */
class OpenList {
  private readonly nodes: Node[] = [];

  push(node: Node): void {
    const { nodes } = this;
    let i = nodes.length;
    nodes.push(node);
    while (i > 0) {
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
    if (last === undefined || nodes.length === 0) {
      return top;
    }
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= nodes.length) {
        break;
      }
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

function trace(end: Node): readonly Point[] {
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
  const fits = (x: number, y: number) => hitmap.fits(x, y, width, height);

  // Without this, discovering that a goal is inside a wall would cost the
  // whole budget.
  if (!fits(to.x, to.y)) {
    return null;
  }

  const keyOf = (x: number, y: number) => y * hitmap.width + x;
  const closed = new Set<number>();
  const cheapest = new Map<number, number>([[keyOf(from.x, from.y), 0]]);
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
    if (!current) {
      return null;
    }
    const { x, y } = current;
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

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nextKey = keyOf(x + dx, y + dy);
        if (closed.has(nextKey) || !fits(x + dx, y + dy)) {
          continue;
        }
        const diagonal = dx !== 0 && dy !== 0;
        // Don't cut corners.
        if (diagonal && !(fits(x + dx, y) && fits(x, y + dy))) {
          continue;
        }
        const g = current.g + (diagonal ? DIAGONAL_COST : STRAIGHT_COST);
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
  return null;
}
