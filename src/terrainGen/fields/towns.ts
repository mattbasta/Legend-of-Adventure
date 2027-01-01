// A town: something to gather round in the middle of a field, and buildings
// put round it in a spiral, with roads between one ring of them and the next.
// docs/region-generation.md has the design.

import * as rng from "../../rng.ts";
import { EntityType } from "../../types.ts";
import type { Canvas, Piece, Tile } from "../canvas.ts";
import * as pairing from "../pairing.ts";
import { FIELDS as T } from "./tiles.ts";

/** One field in this many has a town. */
const TOWN_ODDS = 9;

/**
 * Whether the field at these coordinates has a town on it. The field where
 * everyone starts always has.
 */
export const isTown = (x: number, y: number) =>
  (x === 0 && y === 0) || pairing.getCoordInt(x, y) % TOWN_ODDS === 0;

const MIN_SOLDIERS = 1;
const MAX_SOLDIERS = 2;
const CHILDREN = 3;

/**
 * Who lives in a town. They start anywhere on its field that there is room
 * for them, and not only in the town.
 */
export function townsfolk(anywhere: Canvas, r: rng.RNG) {
  const soldiers = r.range(MIN_SOLDIERS, MAX_SOLDIERS + 1);
  for (let i = 0; i < soldiers; i++) {
    anywhere.addEntityAnywhere(EntityType.soldier, r);
  }
  anywhere.addEntityAnywhere(EntityType.bully, r);
  for (let i = 0; i < CHILDREN; i++) {
    anywhere.addEntityAnywhere(EntityType.child, r);
  }
  anywhere.addEntityAnywhere(EntityType.trader, r);
}

const ROAD_WIDTH = 4;
const ROAD = T.road.middle.tiles[0]!;

const BUILDINGS_MIN = 9;
const BUILDINGS_MAX = 15;
// A town stops growing when it is this near the edge of its field. The field
// is not as wide as the far edge, so only the near one ever stops it.
const TOWN_MIN_EDGE = 10;
const TOWN_MAX_EDGE = 190;

/** Where whoever goes in at a door is put, inside. */
const INSIDE_THE_DOOR = { x: 25, y: 48 };

/** Counts the doors of a town, which is how its houses and shops are told apart. */
interface Doors {
  next: number;
}

interface Building {
  piece: Piece;
  /** More than one of these can stand in a town. */
  repeats?: true;
  /** Draws it on a lot of its own size. */
  build(lot: Canvas, doors: Doors): void;
}

/** Puts up a building that is nothing but its picture. */
const stamped = (piece: Piece) => (lot: Canvas) => lot.stamp(0, 0, piece);

/** A building with a door, which leads to an inside of its own. */
const withDoor =
  (piece: Piece, type: "house" | "shop", doorX: number, doorY: number) =>
  (lot: Canvas, doors: Doors) => {
    lot.stamp(0, 0, piece);
    lot
      .child(doorX, doorY, 1, 1, "door")
      .portal(`${type}:0:0:${doors.next++}`, INSIDE_THE_DOOR);
  };

function graveyard(lot: Canvas) {
  lot.stamp(0, 0, T.graveyard);
  // Nobody squeezes between the headstones that stand in a row.
  lot.child(6, 3, 5, 2).block();
}

// In the order they are picked from.
const BUILDINGS = {
  plaza: { piece: T.plaza, build: stamped(T.plaza) },
  well: { piece: T.well, build: stamped(T.well) },
  clock: { piece: T.clock, build: stamped(T.clock) },
  graveyard: { piece: T.graveyard, build: graveyard },
  shop: {
    piece: T.shop,
    repeats: true,
    build: withDoor(T.shop, "shop", 4, 6),
  },
  house: {
    piece: T.house,
    repeats: true,
    build: withDoor(T.house, "house", 3, 6),
  },
} satisfies Record<string, Building>;
type BuildingName = keyof typeof BUILDINGS;

/** What a town can be built round. */
const TOWN_CENTERS: BuildingName[] = ["plaza", "well"];

/** How far a town reaches, which grows as buildings are put round it. */
interface Bounds {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The four sides of a ring of buildings, in the order they are built: down
 * the right, back along the bottom, up the left and along the top.
 */
const Going = { Down: 0, Left: 1, Up: 2, Right: 3 } as const;
type Going = (typeof Going)[keyof typeof Going];

export function drawTown(town: Canvas, r: rng.RNG) {
  const available = Object.keys(BUILDINGS) as BuildingName[];
  const doors: Doors = { next: 0 };

  const put = (name: BuildingName, x: number, y: number) => {
    const building: Building = BUILDINGS[name];
    const { width, height } = building.piece;
    const lot = town.child(x, y, width, height, name);
    // What stood here before is gone, and its walls with it.
    lot.unblock();
    building.build(lot, doors);
  };

  const pave = (x: number, y: number, width: number, height: number) => {
    if (width > 0 && height > 0) {
      road(town.child(x, y, width, height));
    }
  };

  const centerName = TOWN_CENTERS[r.range(0, TOWN_CENTERS.length)]!;
  const center = BUILDINGS[centerName].piece;
  const centerX = (((town.width / 2) | 0) - center.width / 2) | 0;
  const centerY = (((town.height / 2) | 0) - center.height / 2) | 0;
  put(centerName, centerX, centerY);
  available.splice(available.indexOf(centerName), 1);

  const bounds: Bounds = {
    top: centerY,
    right: centerX + center.width,
    bottom: centerY + center.height + ROAD_WIDTH,
    left: centerX,
  };
  const hasRoom = () =>
    Object.values(bounds).every(
      (edge) => edge > TOWN_MIN_EDGE && edge < TOWN_MAX_EDGE,
    );

  const buildingLimit = r.range(BUILDINGS_MIN, BUILDINGS_MAX + 1);
  let buildingCount = 0;

  for (let ring = 1; hasRoom() && buildingCount < buildingLimit; ring++) {
    const old = { ...bounds };
    for (const going of Object.values(Going)) {
      // The corner that this side of the ring starts from. A building is put
      // with one of its own corners there, whichever keeps it outside the
      // ring before.
      let [x, y] = {
        [Going.Down]: [old.right + ROAD_WIDTH, old.top],
        [Going.Left]: [old.right, old.bottom],
        [Going.Up]: [old.left - ROAD_WIDTH, old.bottom],
        [Going.Right]: [old.left, old.top - ROAD_WIDTH],
      }[going] as [x: number, y: number];
      const isPastTheEnd = () =>
        ({
          [Going.Down]: y > old.bottom,
          [Going.Left]: x < old.left,
          [Going.Up]: y < old.top,
          [Going.Right]: x > old.right,
        })[going];

      // How far this side sticks out from the ring before.
      let deepest = 0;
      while (!isPastTheEnd()) {
        const index = r.range(0, available.length);
        const name = available[index]!;
        const building: Building = BUILDINGS[name];
        if (!building.repeats) {
          available.splice(index, 1);
        }
        const { width, height } = building.piece;

        switch (going) {
          case Going.Down:
            put(name, x, y);
            y += height;
            deepest = Math.max(deepest, width);
            break;
          case Going.Left:
            put(name, x - width, y);
            x -= width;
            deepest = Math.max(deepest, height);
            break;
          case Going.Up:
            put(name, x - width, y - height);
            y -= height;
            deepest = Math.max(deepest, width);
            break;
          case Going.Right:
            put(name, x, y - height);
            x += width;
            deepest = Math.max(deepest, height);
            break;
        }
        buildingCount += 1;

        // The road between this side and the ring before, as far as the
        // buildings have got. It is laid again, longer, after each one.
        switch (going) {
          case Going.Down:
            pave(old.right, old.top, ROAD_WIDTH, y - old.top);
            bounds.right = x + deepest;
            break;
          case Going.Left:
            if (ring === 1) {
              pave(
                x - width,
                old.bottom - ROAD_WIDTH,
                Math.max(old.right - x + width, center.width + ROAD_WIDTH) | 0,
                ROAD_WIDTH,
              );
            }
            pave(x - width, y + deepest, old.right - x + width, ROAD_WIDTH);
            bounds.bottom = y + deepest + ROAD_WIDTH;
            // The road down the right goes on to meet it.
            pave(old.right, old.bottom, ROAD_WIDTH, bounds.bottom - old.bottom);
            break;
          case Going.Up:
            pave(
              x,
              Math.min(y, old.top) - ROAD_WIDTH,
              ROAD_WIDTH,
              Math.max(old.bottom - y, old.bottom - old.top),
            );
            bounds.left = x - deepest;
            break;
          case Going.Right:
            pave(
              old.left,
              y,
              Math.max(x - old.left, bounds.right - old.left) | 0,
              ROAD_WIDTH,
            );
            if (x > bounds.right) {
              bounds.right = x;
            }
            bounds.top = y - deepest;
            break;
        }

        if (buildingCount >= buildingLimit) {
          break;
        }
      }
    }
  }

  roadEdges(town);
}

/**
 * Lays road over whatever is there. A wall that was there is still a wall
 * afterwards, though it now looks like road: it always has been.
 */
function road(stretch: Canvas) {
  for (let y = 0; y < stretch.height; y++) {
    for (let x = 0; x < stretch.width; x++) {
      if (stretch.isSolid(x, y)) {
        stretch.child(x, y, 1, 1).block();
      }
    }
  }
  stretch.fill(ROAD);
}

const ROAD_PARTS = [
  "topLeft",
  "top",
  "topRight",
  "left",
  "middle",
  "right",
  "bottomLeft",
  "bottom",
  "bottomRight",
] as const;

/**
 * Gives the roads their edges, once all of them are laid: a road is a nine
 * patch that is drawn along whatever shape the roads have made.
 */
function roadEdges(town: Canvas) {
  const { width, height } = town;
  const isRoad = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      isRoad[y * width + x] = town.get(x, y) === ROAD ? 1 : 0;
    }
  }
  const roadAt = (x: number, y: number) => isRoad[y * width + x] === 1;

  // The cells on the edge of the field are left as they are.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (!roadAt(x, y)) {
        continue;
      }
      const above = roadAt(x, y - 1);
      const below = roadAt(x, y + 1);
      const onLeft = roadAt(x - 1, y);
      const onRight = roadAt(x + 1, y);
      // A road one tile wide has no tiles of its own.
      if ((!above && !below) || (!onLeft && !onRight)) {
        continue;
      }
      const row = above ? (below ? 1 : 2) : 0;
      const column = onLeft ? (onRight ? 1 : 2) : 0;
      const part = ROAD_PARTS[row * 3 + column]!;
      if (part !== "middle") {
        town.set(x, y, T.road[part].tiles[0]!);
        continue;
      }

      // Road on every side. It bends where one of the corners is not road,
      // and is left plain where two or more are not.
      const bends: Tile[] = [];
      for (const [dx, dy, bend] of [
        [-1, -1, T.roadBends.topLeft],
        [1, -1, T.roadBends.topRight],
        [-1, 1, T.roadBends.bottomLeft],
        [1, 1, T.roadBends.bottomRight],
      ] as const) {
        if (!roadAt(x + dx, y + dy)) {
          bends.push(bend);
        }
      }
      if (bends.length === 1) {
        town.set(x, y, bends[0]!);
      }
    }
  }
}
