// Which rooms a level of a dungeon has, and which of them join. It is worked
// out once for the whole level, before any room is drawn, and is plain data,
// so that it can be checked and asked about. docs/region-generation.md has
// the design.

import * as rng from "../../rng.ts";
import * as pairing from "../pairing.ts";
import { check as checkPlan, OPPOSITE, Side } from "../plan.ts";

/** A level has room for this many rooms each way, at the least and the most. */
const MIN_SIZE = 3;
const MAX_SIZE = 7;
const STAIRS_DOWN_ODDS = 7; // out of 10
const BOSS_ODDS = 3; // out of 10
const ANGEL_ODDS = 3; // out of 10

export const DungeonRoomType = {
  Room: "room",
  Lobby: "lobby",
  Treasure: "treasure",
  MobDrop: "mob_drop",
  Stairwell: "stairwell",
  Boss: "boss",
  Angel: "angel",
} as const;
export type DungeonRoomType =
  (typeof DungeonRoomType)[keyof typeof DungeonRoomType];

// Rooms can randomly be any of these types. These rooms aren't special
// and have no limit per dungeon level. The lobby is not among them: it has the
// way out, so only the room you arrive in is one.
const COMMON_ROOM_TYPES = [
  DungeonRoomType.Room,
  DungeonRoomType.Treasure,
  DungeonRoomType.MobDrop,
];

export interface LevelRoom {
  /** `room:<x>,<y>`. A room keeps its id however the level is planned. */
  id: string;
  /**
   * Where it is, counted from the room you arrive in, which is at 0, 0. These
   * are the x and y of the room's region.
   */
  x: number;
  y: number;
  type: DungeonRoomType;
  /** The sides it has a way out on, to another room. */
  passages: Side[];
  /** Whether no way leads on from it, further from the room you arrive in. */
  deadEnd: boolean;
}

/** A way from one room to the room beside it. */
export interface Passage {
  from: string;
  to: string;
  /** The side of `from` that it leaves by. */
  side: Side;
}

export interface LevelPlan {
  /**
   * A level is a grid of places for rooms. This is where the grid's top left
   * is, and how many places it has each way.
   */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Row after row. Not every place in the grid has a room. */
  rooms: LevelRoom[];
  /** Each leads away from the room you arrive in, in the order it was dug. */
  links: Passage[];
  /** The room you arrive in, which has the way out. */
  entrance: string;
}

export const roomId = (x: number, y: number) => `room:${x},${y}`;

/** The ways out of a room, in the order they have always been tried in. */
const STEPS: ReadonlyArray<{ side: Side; dx: number; dy: number }> = [
  { side: Side.Bottom, dx: 0, dy: 1 },
  { side: Side.Right, dx: 1, dy: 0 },
  { side: Side.Top, dx: 0, dy: -1 },
  { side: Side.Left, dx: -1, dy: 0 },
];

/** A place in the grid while the level is being dug. */
interface Place {
  type: DungeonRoomType;
  /** A room has been dug here. */
  dug: boolean;
  /** A passage leads here, and a room will be dug. */
  waiting: boolean;
  passages: Set<Side>;
  waysOn: number;
}

/**
 * Plans a level. It draws nothing, and the same dice always give the same
 * plan.
 *
 * A level is dug outwards from the room you arrive in: a room at a time,
 * picked from those that a passage already leads to, and given passages to
 * some of the places around it that have no room yet. So the passages never
 * form a loop, and every room can be walked to.
 */
export function planLevel(r: rng.RNG): LevelPlan {
  const width = r.range(MAX_SIZE - MIN_SIZE) + MIN_SIZE;
  const height = r.range(MAX_SIZE - MIN_SIZE) + MIN_SIZE;
  const entranceY = r.range(height);
  const entranceX = r.range(width);

  const grid: Place[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => ({
      type: DungeonRoomType.Room,
      dug: false,
      waiting: false,
      passages: new Set<Side>(),
      waysOn: 0,
    })),
  );
  const links: Passage[] = [];
  const idAt = (x: number, y: number) => roomId(x - entranceX, y - entranceY);

  const isFree = (x: number, y: number) => {
    const place = grid[y]?.[x];
    return place !== undefined && !place.dug && !place.waiting;
  };

  const dig = (x: number, y: number) => {
    const place = grid[y]![x]!;
    const isEntrance = x === entranceX && y === entranceY;
    place.dug = true;
    place.waiting = false;
    place.type = isEntrance
      ? DungeonRoomType.Lobby
      : COMMON_ROOM_TYPES[r.range(COMMON_ROOM_TYPES.length)]!;

    const shuffled = [...STEPS];
    rng.shuffledIndices(r, STEPS.length).forEach((to, from) => {
      shuffled[to] = STEPS[from]!;
    });

    let ways = shuffled.filter(({ dx, dy }) => isFree(x + dx, y + dy));
    if (!isEntrance && ways.length > 1) {
      ways = ways.slice(0, r.range(ways.length - 1) + 1);
    }
    place.waysOn = ways.length;
    for (const { side, dx, dy } of ways) {
      const next = grid[y + dy]![x + dx]!;
      place.passages.add(side);
      next.passages.add(OPPOSITE[side]);
      next.waiting = true;
      toDig.push([x + dx, y + dy]);
      links.push({ from: idAt(x, y), to: idAt(x + dx, y + dy), side });
    }
  };

  const toDig: Array<[x: number, y: number]> = [[entranceX, entranceY]];
  grid[entranceY]![entranceX]!.waiting = true;
  while (toDig.length) {
    const [[x, y]] = toDig.splice(r.range(toDig.length), 1) as [
      [x: number, y: number],
    ];
    dig(x, y);
  }

  // The dead ends. There is always at least one: the passages form a tree
  // that starts at the room you arrive in, which itself always leads
  // somewhere.
  const deadEnds = grid.flat().filter((place) => place.dug && !place.waysOn);

  if (r.range(10) <= STAIRS_DOWN_ODDS) {
    deadEnds[r.range(deadEnds.length)]!.type = DungeonRoomType.Stairwell;
  }
  // A boss may take the room the stairs were given, and then the level has
  // none. An angel takes what the boss left.
  for (const [odds, type] of [
    [BOSS_ODDS, DungeonRoomType.Boss],
    [ANGEL_ODDS, DungeonRoomType.Angel],
  ] as const) {
    if (deadEnds.length > 0 && r.range(10) <= odds) {
      const [room] = deadEnds.splice(r.range(deadEnds.length), 1);
      room!.type = type;
    }
  }

  const rooms: LevelRoom[] = [];
  grid.forEach((row, y) =>
    row.forEach((place, x) => {
      if (!place.dug) {
        return;
      }
      rooms.push({
        id: idAt(x, y),
        x: x - entranceX,
        y: y - entranceY,
        type: place.type,
        passages: Object.values(Side).filter((side) =>
          place.passages.has(side),
        ),
        deadEnd: place.waysOn === 0,
      });
    }),
  );

  return {
    // Taken from nothing, because -0 is not what JSON makes of it.
    left: 0 - entranceX,
    top: 0 - entranceY,
    width,
    height,
    rooms,
    links,
    entrance: roomId(0, 0),
  };
}

const plans = new Map<string, LevelPlan>();

/**
 * The plan of the level that the region `parent` leads down to. Every room of
 * the level is cut from the one plan, so it is kept.
 */
export function getLevelPlan(parent: string): LevelPlan {
  let plan = plans.get(parent);
  if (!plan) {
    plan = planLevel(new rng.MT(pairing.getNameInt(parent)));
    plans.set(parent, plan);
  }
  return plan;
}

/** Whether the level's grid has a place at these coordinates. */
export function isInLevel(plan: LevelPlan, x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= plan.left &&
    x < plan.left + plan.width &&
    y >= plan.top &&
    y < plan.top + plan.height
  );
}

/** The room at these coordinates, if one was dug there. */
export function roomAt(
  plan: LevelPlan,
  x: number,
  y: number,
): LevelRoom | undefined {
  return plan.rooms.find((room) => room.x === x && room.y === y);
}

/**
 * Everything that is wrong with the plan of a level, in words. Empty for a
 * good one.
 *
 * The stairs, a boss and an angel are in rooms of the plan, so that every
 * room can be walked to says that they can be.
 */
export function check(plan: LevelPlan): string[] {
  const problems = checkPlan(plan);
  const byId = new Map(plan.rooms.map((room) => [room.id, room]));

  for (const { id, x, y } of plan.rooms) {
    if (!isInLevel(plan, x, y)) {
      problems.push(`${id} is outside the level`);
    }
  }

  const lobbies = plan.rooms
    .filter(({ type }) => type === DungeonRoomType.Lobby)
    .map(({ id }) => id);
  if (lobbies.length !== 1 || lobbies[0] !== plan.entrance) {
    problems.push(
      `the way out is in ${lobbies.join(" and ") || "no room"}, ` +
        "which is not the room you arrive in and no other",
    );
  }

  for (const { from, to, side } of plan.links) {
    const [a, b] = [byId.get(from), byId.get(to)];
    const { dx, dy } = STEPS.find((step) => step.side === side)!;
    if (a && b && (b.x !== a.x + dx || b.y !== a.y + dy)) {
      problems.push(
        `${to} is not on the ${side} of ${from}, but is joined to it`,
      );
    }
  }

  if (!plan.rooms.some((room) => room.deadEnd)) {
    problems.push("no room is a dead end, and the stairs go in one");
  }

  return problems;
}
