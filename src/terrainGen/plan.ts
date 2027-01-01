// What the plan of a building's floor and the plan of a dungeon's level have
// in common: rooms, the ways between them, and the room you come in by.
// docs/region-generation.md has the design.

export const Side = {
  Top: "top",
  Right: "right",
  Bottom: "bottom",
  Left: "left",
} as const;
export type Side = (typeof Side)[keyof typeof Side];

/** The side a way arrives on, when it left by this one. */
export const OPPOSITE: Record<Side, Side> = {
  [Side.Top]: Side.Bottom,
  [Side.Right]: Side.Left,
  [Side.Bottom]: Side.Top,
  [Side.Left]: Side.Right,
};

/** Which rooms there are and which of them join. Plain data. */
export interface Plan {
  readonly rooms: ReadonlyArray<{ readonly id: string }>;
  readonly links: ReadonlyArray<{ readonly from: string; readonly to: string }>;
  /** The room you come in by. */
  readonly entrance: string;
}

/**
 * Everything that is wrong with a plan, in words. Empty for a good one.
 *
 * This is where the rule lives that every room can be walked to from the
 * entrance.
 */
export function check(plan: Plan): string[] {
  const problems: string[] = [];
  const ids = new Set(plan.rooms.map((room) => room.id));
  if (ids.size !== plan.rooms.length) {
    problems.push("two rooms have the same id");
  }
  if (!ids.has(plan.entrance)) {
    problems.push(`the entrance, ${plan.entrance}, is not a room of the plan`);
  }

  const neighbours = new Map<string, string[]>();
  for (const { from, to } of plan.links) {
    for (const [a, b] of [
      [from, to],
      [to, from],
    ] as const) {
      if (!ids.has(a)) {
        problems.push(`a way between rooms leads to ${a}, which is not a room`);
      }
      neighbours.set(a, [...(neighbours.get(a) ?? []), b]);
    }
  }

  const reached = new Set<string>();
  const toVisit = [plan.entrance];
  for (let next = toVisit.pop(); next; next = toVisit.pop()) {
    if (reached.has(next)) {
      continue;
    }
    reached.add(next);
    toVisit.push(...(neighbours.get(next) ?? []));
  }
  for (const id of ids) {
    if (!reached.has(id)) {
      problems.push(`${id} cannot be walked to from the entrance`);
    }
  }

  return problems;
}
