// Which rooms a house or a shop has, and which of them join. It is worked out
// before anything is drawn, and is plain data, so that it can be checked and
// asked about. docs/region-generation.md has the design.

import type { RNG } from "../../rng.ts";
import { RegionType } from "../constants.ts";

export const RoomType = {
  Lobby: "lobby",
  Stairs: "stairs",
  Plain: "room",
  Bed: "bed",
  // NOTE: shares a value with Bed (preserved from the original enum, where
  // RoomType.Storage === RoomType.Bed).
  Storage: "bed",
} as const;
export type RoomType = (typeof RoomType)[keyof typeof RoomType];

export const Side = {
  Top: "top",
  Right: "right",
  Bottom: "bottom",
  Left: "left",
} as const;
export type Side = (typeof Side)[keyof typeof Side];

/** A floor has room for this many rooms each way. */
export const GRID = 3;

export interface Room {
  /** `room:<column>,<row>`. A room keeps its id however the floor is planned. */
  id: string;
  /** Where it is among the rooms, from the left and from the back. */
  column: number;
  row: number;
  type: RoomType;
  /** The sides it has a way out on, to another room. */
  doors: Side[];
  /** Whether its back wall is an outside wall, and so has windows. */
  windows: boolean;
}

/** A hallway, from one room to the room on its right or the one below it. */
export interface Link {
  from: string;
  to: string;
  direction: "across" | "down";
}

export interface FloorPlan {
  /** Row after row, from the back of the building. */
  rooms: Room[];
  links: Link[];
  /** The room with the door to the street. */
  entrance: string;
}

/** What is in each place of the grid, row after row. */
export type Layout = Array<RoomType | undefined>;

export const roomId = (column: number, row: number) => `room:${column},${row}`;

const buildingStairOdds: Partial<Record<RegionType, number>> = {
  [RegionType.House]: 3,
  [RegionType.Shop]: 2,
};

/**
 * Plans the floor of a house or a shop. Draws nothing, and the same dice
 * always give the same plan.
 */
export function planFloor(type: RegionType, r: RNG): FloorPlan {
  const stairOdds = buildingStairOdds[type] || 3;
  const hasStairs = r.range(0, 10) > stairOdds;

  const layout: Layout = [];
  const availableRooms: Array<RoomType> = [];

  function filled(x: number, y: number) {
    return Boolean(layout[y * GRID + x]);
  }
  function getRoomType() {
    return availableRooms[r.range(0, availableRooms.length)]!;
  }
  function setRoom(x: number, y: number, value: RoomType = getRoomType()) {
    layout[y * GRID + x] = value;
  }
  function chance() {
    return r.uniform() > 0.5;
  }

  if (type === RegionType.Shop) {
    availableRooms.push(RoomType.Plain);
    availableRooms.push(RoomType.Storage);
    setRoom(1, 2, RoomType.Lobby);
  } else {
    availableRooms.push(RoomType.Plain);
    availableRooms.push(RoomType.Bed);
    setRoom(1, 2, RoomType.Plain);
  }

  if (chance()) {
    setRoom(0, 2);
  }
  if (chance() || !filled(0, 2)) {
    setRoom(2, 2);
  }
  if (type !== RegionType.Shop && chance()) {
    setRoom(1, 1);
  }
  if ((filled(0, 2) || filled(1, 1)) && chance()) {
    setRoom(0, 1);
  }
  if ((filled(2, 2) || filled(1, 1)) && chance()) {
    setRoom(2, 1);
  }
  if (filled(0, 1) && chance()) {
    setRoom(0, 0);
  }
  if (filled(2, 1) && chance()) {
    setRoom(2, 0);
  }
  if ((filled(0, 0) || filled(2, 0)) && chance()) {
    // Go filled (2, 0) here, which could leave it with no way in.
    setRoom(1, 0);
  }

  if (hasStairs) {
    for (let i = 0; i < GRID * GRID; i++) {
      if (layout[i] !== RoomType.Plain) {
        continue;
      }
      layout[i] = RoomType.Stairs;
      break;
    }
  }

  return floorPlanOf(layout, type);
}

/** The plan of a floor whose rooms are already chosen. */
export function floorPlanOf(layout: Layout, type: RegionType): FloorPlan {
  const at = (column: number, row: number) => layout[row * GRID + column];

  const rooms: Room[] = [];
  const links: Link[] = [];
  for (let row = 0; row < GRID; row++) {
    for (let column = 0; column < GRID; column++) {
      const roomType = at(column, row);
      if (!roomType) {
        continue;
      }
      const id = roomId(column, row);

      const roofed = Array.from({ length: row }, (_, above) => above).some(
        (above) => at(column, above),
      );
      rooms.push({
        id,
        column,
        row,
        type: roomType,
        doors: [],
        windows: roomType !== RoomType.Stairs && !roofed,
      });

      if (column < GRID - 1 && at(column + 1, row)) {
        links.push({
          from: id,
          to: roomId(column + 1, row),
          direction: "across",
        });
      }
      // Nothing opens onto a shop's lobby from behind its counter.
      const behindTheCounter =
        type === RegionType.Shop && column === 1 && row === 1;
      if (row < GRID - 1 && at(column, row + 1) && !behindTheCounter) {
        links.push({
          from: id,
          to: roomId(column, row + 1),
          direction: "down",
        });
      }
    }
  }

  const byId = new Map(rooms.map((room) => [room.id, room]));
  for (const { from, to, direction } of links) {
    const across = direction === "across";
    byId.get(from)!.doors.push(across ? Side.Right : Side.Bottom);
    byId.get(to)!.doors.push(across ? Side.Left : Side.Top);
  }

  return { rooms, links, entrance: roomId(1, 2) };
}

/**
 * Everything that is wrong with a plan, in words. Empty for a good one.
 *
 * This is where the rule lives that every room can be walked to from the door
 * to the street.
 */
export function check(plan: FloorPlan): string[] {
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
        problems.push(`a hallway leads to ${a}, which is not a room`);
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
