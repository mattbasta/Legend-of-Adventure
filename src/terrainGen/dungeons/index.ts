// A room of a dungeon, drawn from the plan of its level.
// docs/region-generation.md has the design.
//
// A room is a region of its own, and the rooms beside it are the regions
// beside it. So a passage is drawn only as far as the region's edge, and the
// room it leads to draws the rest.

import * as rng from "../../rng.ts";
import { EntityType } from "../../types.ts";
import type { Canvas } from "../canvas.ts";
import * as pairing from "../pairing.ts";
import { Side } from "../plan.ts";
import type { RegionAddress, RegionKind } from "../regionKind.ts";
import {
  DungeonRoomType,
  getLevelPlan,
  isInLevel,
  roomAt,
  type LevelRoom,
} from "./levelPlan.ts";
import { DUNGEONS as T } from "./tiles.ts";

const STATUE_ODDS = 6; // out of 10, against
const CRACKED_TILES = 15;

const MAX_MONSTERS = 3;
/** The first of a room's monsters is one, and every fourth after it. */
const DEATH_WAKER_EVERY = 4;

/** Where on a room's region the way to the room on each side is cut. */
const PASSAGES: Record<
  Side,
  [x: number, y: number, width: number, height: number]
> = {
  [Side.Top]: [12, 0, 4, 4],
  [Side.Right]: [-4, 12, 4, 4],
  [Side.Bottom]: [12, -4, 4, 4],
  [Side.Left]: [0, 12, 4, 4],
};

/** Where whoever takes the stairs down is put, in the room they lead to. */
const BELOW = { x: 14, y: 14 };
/**
 * Where whoever takes the stairs up is put, if they never came down them: a
 * tile clear of the stairs down, which would take them right back.
 */
const ABOVE = { x: 14, y: 15 };

/** What a room needs to be drawn: what it is for, and its ways out. */
type RoomToDraw = Pick<LevelRoom, "type" | "passages">;

/**
 * A place in the level that no passage was dug to. It is still a region, so it
 * is drawn, as a room with no way in or out.
 */
const SEALED: RoomToDraw = { type: DungeonRoomType.Room, passages: [] };

export const DUNGEON_KIND: RegionKind = {
  size: [28, 28],
  tileset: "tileset_dungeons",
  tiles: T,
  draw: drawDungeon,
};

/**
 * Draws the room at this address: its coordinates are its place in the level
 * that its parent leads down to.
 */
export function drawDungeon(canvas: Canvas, { parentID, x, y }: RegionAddress) {
  const plan = getLevelPlan(parentID);
  if (!isInLevel(plan, x, y)) {
    return;
  }
  const room = roomAt(plan, x, y) ?? SEALED;

  // Seeded by where the room is and not by which dungeon it is in, so the
  // same room of every dungeon cracks alike. That goes when each room gets
  // dice of its own.
  const r = new rng.MT(pairing.getCoordInt(x, y));
  drawDungeonRoom(canvas, room, r);

  // What lurks is rolled with dice of its own, seeded like the ones above.
  monsters(canvas.inset(1), new rng.MT(pairing.getCoordInt(x, y)));
}

/** The undead of a room, wherever in it there is room for them. */
function monsters(anywhere: Canvas, r: rng.RNG) {
  const count = r.range(0, MAX_MONSTERS + 1);
  for (let i = 0; i < count; i++) {
    anywhere.addEntityAnywhere(
      i % DEATH_WAKER_EVERY === 0 ? EntityType.deathWaker : EntityType.zombie,
      r,
    );
  }
}

/** Draws a room and what is in it. The canvas is the whole of its region. */
export function drawDungeonRoom(canvas: Canvas, room: RoomToDraw, r: rng.RNG) {
  const floor = canvas.fillNinePatch(T.room, "floor");
  for (const side of room.passages) {
    passage(canvas, side);
  }

  FIXTURES[room.type](floor);
  cracks(canvas, r);
  // A statue is rolled for after the cracks, and not with what else a room
  // has, because that is the order the dice have always been thrown in. It
  // goes into the table when each room gets dice of its own.
  if (room.type === DungeonRoomType.Room) {
    maybeStatue(canvas, r);
  }
}

/** The way to the room on one side, as far as the edge of the region. */
function passage(room: Canvas, side: Side) {
  const [x, y, width, height] = PASSAGES[side];
  room.child(x, y, width, height, `passage:${side}`).fill(T.floor);
  if (side === Side.Left || side === Side.Right) {
    // It has a wall along the front of it, as the room has.
    room.child(x, y + height, width, 1).fill(T.wall);
  }
}

/** The paving in the middle of a room that stairs are set in. */
function paving(floor: Canvas, label: string): Canvas {
  const paved = floor.child(7, 5, 6, 6, label);
  paved.fill(T.paving);
  return paved;
}

function wayOut(floor: Canvas) {
  const paved = paving(floor, "way out");
  paved.set(2, 1, T.stairsUp);
  paved.child(1, 0, 2, 2).portal("..", ABOVE);
}

function wayDown(floor: Canvas) {
  const paved = paving(floor, "way down");
  paved.set(2, 3, T.stairsDown);
  paved.child(1, 2, 2, 2).portal("dungeon:0:0", BELOW);
}

const nothing = () => {};

/**
 * What each type of room has built into it. Four of them have nothing yet,
 * and this is where they get it.
 */
const FIXTURES = {
  [DungeonRoomType.Room]: nothing,
  [DungeonRoomType.Lobby]: wayOut,
  [DungeonRoomType.Stairwell]: wayDown,
  [DungeonRoomType.Treasure]: nothing,
  [DungeonRoomType.MobDrop]: nothing,
  [DungeonRoomType.Boss]: nothing,
  [DungeonRoomType.Angel]: nothing,
} satisfies Record<DungeonRoomType, (floor: Canvas) => void>;

/**
 * Cracks some of the floor, passages included. The dice are thrown at the
 * whole region until enough of them land on floor, as they always were.
 */
function cracks(room: Canvas, r: rng.RNG) {
  for (let left = CRACKED_TILES; left > 0;) {
    const x = r.range(room.width);
    const y = r.range(room.height);
    if (room.get(x, y) === T.floor) {
      room.set(x, y, T.cracked);
      left--;
    }
  }
}

/** A statue, some of the time, where there are two tiles of bare floor. */
function maybeStatue(room: Canvas, r: rng.RNG) {
  if (r.range(10) <= STATUE_ODDS) {
    return;
  }
  for (;;) {
    const x = r.range(room.width);
    const y = r.range(room.height - 1);
    if (room.get(x, y) === T.floor && room.get(x, y + 1) === T.floor) {
      room.stamp(x, y, T.statues[r.range(T.statues.length)]!);
      return;
    }
  }
}

/** Whether a dungeon's level has a place at these coordinates (0, 0 is the entrance). */
export function isInDungeon(parent: string, x: number, y: number): boolean {
  return isInLevel(getLevelPlan(parent), x, y);
}
