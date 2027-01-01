// The inside of a house or a shop, drawn from its floor plan.
// docs/region-generation.md has the design.
//
// Every function here is handed a canvas and draws on that alone: the floor
// draws rooms, a room draws its walls and hands on its floor, and the floor
// gets a carpet. None of them knows where in the building it is.

import * as rng from "../../rng.ts";
import { EntityType } from "../../types.ts";
import * as pairing from "../pairing.ts";
import type { Canvas } from "../canvas.ts";
import { RegionType } from "../constants.ts";
import type { RegionAddress, RegionKind } from "../regionKind.ts";
import {
  planFloor,
  RoomType,
  Side,
  type FloorPlan,
  type Room,
} from "./floorPlan.ts";
import { INTERIORS as T } from "./interiors.ts";
import { chestContents, potSecret } from "./stock.ts";

/** A room is this many tiles each way, walls included. */
export const ROOM_SIZE = 15;
/** How far it is between two rooms. */
const GAP = 3;
/** From one room's corner to the next one's. */
export const ROOM_PITCH = ROOM_SIZE + GAP;

/** How far down a room's side wall the way to the next room starts. */
const HALL_ACROSS_AT = 3;
/** How far along a room's front wall the way to the room below starts. */
const HALL_DOWN_AT = 5;
/** How many rows of the room below the way down cuts through: its back wall. */
const HALL_DOWN_DOORWAY = 4;

/** The three tiles of a room's floor that are in front of each of its doors. */
const THRESHOLDS: Record<
  Side,
  [x: number, y: number, width: number, height: number]
> = {
  [Side.Top]: [5, 0, 3, 1],
  [Side.Right]: [-1, 3, 1, 3],
  [Side.Bottom]: [5, -1, 3, 1],
  [Side.Left]: [0, 3, 1, 3],
};

const STORAGE_ROOM_MAX_CHESTS = 7;
const STORAGE_ROOM_CLEAR_COLUMN = 6; // the left side of the way up
const SHOP_LOBBY_CRATE_ODDS = 3; // out of 10
const SHOP_LOBBY_POT_ODDS = 6; // out of 10

const HOUSE_HOMELIES = 2;
const SHOP_HOMELIES = 4;
const SOLDIER_ODDS = 2; // one building in this many has one
const TRADER_ODDS = 4;

/** How far below the top of its tile the bottom of a chest's body is. */
const CHEST_BELOW_TILE = 0.75;
/** A pot stands a quarter of a tile below its own, as shop pots always have. */
const POT_BELOW_TILE = 1.25;
const POT_VARIANTS = 3;

/** What a room hands to whatever is put in it. */
interface RoomParts {
  /** The whole room, walls included. */
  room: Canvas;
  /** What is inside the walls. */
  floor: Canvas;
}

const coin = (r: rng.RNG) => r.uniform() > 0.5;

/** A house and a shop are the same kind of region, furnished differently. */
export const BUILDING_KIND: RegionKind = {
  size: [52, 52],
  tileset: "tileset_interiors",
  tiles: T,
  draw: drawBuilding,
};

/** Draws the house or shop at this address. */
export function drawBuilding(
  canvas: Canvas,
  { type, parentID, x, y, instance }: RegionAddress,
) {
  // Every door in a town has its own instance, and so its own floor plan.
  const name = parentID + "." + type + (instance != null ? `:${instance}` : "");
  const r = new rng.MT(pairing.getNameInt(name));
  drawFloor(canvas, planFloor(type, r), r);

  // Who and what is inside is rolled with other dice, and once everything is
  // drawn. These know which door of the town this is and not which town, so
  // the same people are behind the third door of every town.
  const here = pairing.getCoordInt(x, y);
  const inside = new rng.MT(
    instance != null ? pairing.getCoordInt(here, instance) : here,
  );
  occupants(canvas.inset(1), type, inside);
  stock(canvas, inside);
}

/** Who is in a building, wherever in it there is room for them. */
function occupants(anywhere: Canvas, type: RegionType, r: rng.RNG) {
  const family = type === RegionType.Shop ? SHOP_HOMELIES : HOUSE_HOMELIES;
  for (let i = 0; i < family; i++) {
    anywhere.addEntityAnywhere(EntityType.homely, r);
  }
  if (r.range(0, SOLDIER_ODDS) === 0) {
    anywhere.addEntityAnywhere(EntityType.soldier, r);
  }
  if (r.range(0, TRADER_ODDS) === 0) {
    anywhere.addEntityAnywhere(EntityType.trader, r);
  }
}

/**
 * Fills every chest and pot that was drawn. They are found by their tiles,
 * row after row, as that is the order their contents have always been rolled
 * in. Once whatever draws one has dice of its own, it can fill it as well.
 */
function stock(building: Canvas, r: rng.RNG) {
  for (let y = 0; y < building.height; y++) {
    for (let x = 0; x < building.width; x++) {
      const tile = building.get(x, y);
      if (tile === T.chest) {
        building.addEntity(
          EntityType.chest,
          x,
          y + CHEST_BELOW_TILE,
          chestContents(r),
        );
      } else if (tile === T.pot) {
        building.addEntity(EntityType.pot, x, y + POT_BELOW_TILE, {
          variant: r.range(0, POT_VARIANTS),
          hides: potSecret(r),
        });
      }
    }
  }
}

/** Draws every room of a floor and the ways between them. */
export function drawFloor(canvas: Canvas, plan: FloorPlan, r: rng.RNG) {
  const rooms = new Map(plan.rooms.map((room) => [room.id, room]));
  const parts = new Map<string, RoomParts>();
  for (const room of plan.rooms) {
    const shell = canvas.child(
      room.column * ROOM_PITCH,
      room.row * ROOM_PITCH,
      ROOM_SIZE,
      ROOM_SIZE,
      room.id,
    );
    const made = roomShell(shell, room);
    parts.set(room.id, made);

    if (room.id === plan.entrance) {
      frontDoor(made.floor.child(...THRESHOLDS[Side.Bottom], "front door"));
    } else if (coin(r)) {
      carpet(made.floor.inset(2, "carpet"));
    }
  }

  for (const { from, direction } of plan.links) {
    hallway(canvas, rooms.get(from)!, direction);
  }

  // What is in a room is rolled for after every room has had its carpet, and
  // not along with it, because that is the order the dice have always been
  // thrown in. It goes when each room gets dice of its own.
  for (const room of plan.rooms) {
    FURNISHINGS[room.type](parts.get(room.id)!, r);
  }
}

/** A room's walls, its windows and its floor. */
function roomShell(room: Canvas, { doors, windows }: Room): RoomParts {
  const floor = room.fillNinePatch(T.room);

  if (windows) {
    const backWall = room.child(1, 1, room.width - 2, T.room.top.height - 1);
    for (let x = 3; x < backWall.width - 1; x += 3) {
      backWall.stamp(x, 1, T.window);
    }
  }
  for (const side of doors) {
    floor.child(...THRESHOLDS[side]).reserve();
  }

  return { room, floor };
}

function frontDoor(mat: Canvas) {
  mat.stamp(0, 0, T.mat);
  mat.portal("..");
}

function carpet(canvas: Canvas) {
  canvas.fillNinePatch(T.carpet);
}

/** The way from a room to the one on its right, or to the one below it. */
function hallway(building: Canvas, from: Room, direction: "across" | "down") {
  const x = from.column * ROOM_PITCH;
  const y = from.row * ROOM_PITCH;

  // A hallway starts on the wall of the room it leaves and ends on the wall of
  // the room it leads to, and is the doorway in both.
  if (direction === "across") {
    building
      .child(
        x + ROOM_SIZE - 1,
        y + HALL_ACROSS_AT,
        T.hallAcross.width,
        T.hallAcross.height,
      )
      .stamp(0, 0, T.hallAcross);
    return;
  }

  const hall = building.child(
    x + HALL_DOWN_AT,
    y + ROOM_SIZE - 1,
    T.hallDown.width,
    T.hallDown.height + HALL_DOWN_DOORWAY,
  );
  hall.stamp(0, 0, T.hallDown);
  // The room below has its back wall here, which the way in goes through.
  hall.inset({ top: T.hallDown.height, left: 1, right: 1 }).fill(T.floor);
}

function shopLobby({ floor }: RoomParts, r: rng.RNG) {
  const counter = floor.child(
    4,
    0,
    T.counter.width,
    T.counter.height,
    "counter",
  );
  counter.stamp(0, 0, T.counter);
  counter.reserve();

  // Wares along the back wall, either side of the counter.
  for (let x = 0; x < floor.width; x++) {
    if (floor.isFree(x, 0) && r.range(10) < SHOP_LOBBY_CRATE_ODDS) {
      floor.set(
        x,
        0,
        coin(r)
          ? T.bins[r.range(T.bins.length)]!
          : T.crates[r.range(T.crates.length)]!,
      );
    }
  }

  // Pots down the side walls, but not in front of a door, and not against the
  // front wall.
  for (const x of [0, -1]) {
    for (let y = 0; y < floor.height - 1; y++) {
      if (floor.isFree(x, y) && r.range(10) < SHOP_LOBBY_POT_ODDS) {
        floor.set(x, y, T.pot);
      }
    }
  }
}

/**
 * Chests, on bare floor in the upper part of the room.
 *
 * They are thrown at the whole room, its walls and the doorways in them
 * included, until enough have landed, because that is how the dice have
 * always been spent. Chests stay out of one column, or they could close off
 * the way through to the room above.
 */
function storage({ room }: RoomParts, r: rng.RNG) {
  const numChests = r.range(0, STORAGE_ROOM_MAX_CHESTS + 1);
  for (let placed = 0; placed < numChests;) {
    const x = r.range(0, room.width - 1);
    const y = r.range(0, room.height - 5);
    if (x === STORAGE_ROOM_CLEAR_COLUMN || room.get(x, y) !== T.floor) {
      continue;
    }
    room.set(x, y, T.chest);
    placed++;
  }
}

function nothing() {}

/** What goes in a room of each type, besides a carpet. */
const FURNISHINGS = {
  [RoomType.Lobby]: shopLobby,
  [RoomType.Plain]: nothing,
  [RoomType.Stairs]: nothing,
  // A bedroom and a storage room are one type, so houses get chests too.
  [RoomType.Bed]: storage,
} satisfies Record<RoomType, (parts: RoomParts, r: rng.RNG) => void>;
