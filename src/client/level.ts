import type { LevelData } from "../shared/messages.ts";
import * as canvases from "./canvases.ts";
import * as comm from "./comm.ts";
import * as entities from "./entities.ts";
import EventTarget from "./events.ts";
import type { GameImages } from "./images.ts";
import settings from "./settings.ts";
import { onFit } from "./viewport.ts";

interface Point {
  x: number;
  y: number;
}

let offsetX = 0;
let offsetY = 0;

/** What the game is drawn in: all that the controls and the keyboard leave. */
const scene = document.getElementById("scene") as HTMLDivElement;
let offsetW = scene.clientWidth;
let offsetH = scene.clientHeight;

const tilesize = settings.tilesize;

const levelEvents = new EventTarget<{
  pause: [];
  unload: [];
  unpause: [];
  redraw: [];
  newLevel: [number, number, LevelData["hitmap"]];
  stateUpdated: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
}>();

function measure() {
  const { clientWidth, clientHeight } = scene;
  if (clientWidth === offsetW && clientHeight === offsetH) return;
  offsetW = clientWidth;
  offsetH = clientHeight;
  setCenterPosition();
}
// In time for the next frame. The observer is a frame late, but also notices when
// something else in the page makes room or takes it.
onFit(measure);
new ResizeObserver(measure).observe(scene);

/** Not there until the server has sent the first level. */
let levelData: LevelData;

export function setCenterPosition() {
  if (!levelData) return;

  const level_h = levelData.h * tilesize;
  const level_w = levelData.w * tilesize;

  if (offsetH > level_h) offsetY = ((offsetH / 2 - level_h / 2) | 0) * -1;
  if (offsetW > level_w) offsetX = ((offsetW / 2 - level_w / 2) | 0) * -1;

  const avatar = entities.getFollowing();
  const x = avatar.x * tilesize;
  const y = avatar.y * tilesize;

  if (level_w > offsetW) {
    // The scene isn't narrower than the canvas

    const half_w = offsetW / 2;

    if (x < half_w) {
      offsetX = 0;
    } else if (x > level_w - half_w) {
      offsetX = level_w - offsetW;
    } else {
      offsetX = x - half_w;
    }
  } else {
    offsetX = (offsetW / 2 - level_w / 2) * -1;
  }

  offsetX = offsetX | 0;

  if (level_h > offsetH) {
    // The scene isn't narrower than the canvas

    const half_h = offsetH / 2;

    if (y < half_h) {
      offsetY = 0;
    } else if (y > level_h - half_h) {
      offsetY = level_h - offsetH;
    } else {
      offsetY = y - half_h;
    }
  } else {
    offsetY = (offsetH / 2 - level_h / 2) * -1;
  }

  offsetY = offsetY | 0;

  const n_x = offsetX * -1;
  const n_y = offsetY * -1;

  levelEvents.fire(
    "stateUpdated",
    offsetX,
    offsetY,
    Math.min(offsetW, level_w),
    Math.min(offsetH, level_h),
    Math.max(n_x, 0),
    Math.max(n_y, 0),
    Math.min(offsetW, level_w),
    Math.min(offsetH, level_h),
  );
}

let betweenLevels = false;

/** Puts everything on hold until the server sends the next level. */
function leaveLevel() {
  betweenLevels = true;
  unload();
}

comm.messages.on("leavingLevel", leaveLevel);

// The next connection puts us in the spawn region.
comm.connection.on("disconnected", leaveLevel);

// Not to be put off until later: the messages that follow are about this level,
// and may be in the same frame.
comm.messages.on("level", ({ level }) => {
  betweenLevels = false;
  prepare(level);
});

function prepare(data: LevelData) {
  levelData = data;
  canvases.setSizes(data.w * tilesize, data.h * tilesize);
  levelEvents.fire("newLevel", data.w, data.h, data.hitmap);

  init();
}

function init() {
  setCenterPosition();
  levelEvents.fire("redraw");
  // Start everything back up
  setCenterPosition();
  console.log("Unpausing game");
  levelEvents.fire("unpause");
}

function unload() {
  // Remove everything level-specific
  console.log("Pausing game");
  levelEvents.fire("pause");
  levelEvents.fire("unload");
}

leaveLevel();

/** Leaves for the region at `x`, `y`, to come in at `arrival`. */
export const load = (x: number, y: number, arrival: Point) => {
  if (betweenLevels) return;
  leaveLevel();
  comm.send({ type: "slide", x, y, arrival });
};
export const canSlide = () => levelData.can_slide;
export const getTileset = () => levelData.tileset as GameImages;
export const getHitmap = () => levelData.hitmap;
export const getTerrain = () => levelData.level;
export const getX = () => levelData.x;
export const getY = () => levelData.y;
export const getW = () => levelData.w;
export const getH = () => levelData.h;
export const getPortals = () => levelData.portals;
export const getWindowSize = () => ({ width: offsetW, height: offsetH });

export const on = levelEvents.endpoint().on;
