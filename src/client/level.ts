import * as canvases from "./canvases.ts";
import * as comm from "./comm.ts";
import * as entities from "./entities.ts";
import EventTarget from "./events.ts";
import type { GameImages } from "./images.ts";
import settings from "./settings.ts";

let offsetX = 0;
let offsetY = 0;
let offsetW = document.body.offsetWidth;
let offsetH = document.body.offsetHeight;

const tilesize = settings.tilesize;

export type LevelData = {
  h: number;
  w: number;
  x: number;
  y: number;

  can_slide: boolean;

  tileset: GameImages;
  level: Array<Array<number>>;
  hitmap: Array<Array<0 | 1>>;
  portals: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    target: string;
  }>;
};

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

window.addEventListener("resize", () => {
  offsetW = document.body.offsetWidth;
  offsetH = document.body.offsetHeight;
  // There is nothing to center until the server has sent the first level.
  if (levelData) setCenterPosition();
});

let levelData: LevelData;

export function setCenterPosition() {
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

let alreadyListening = false;
async function registerLevel(position?: string) {
  if (alreadyListening) {
    return;
  }
  unload();
  alreadyListening = true;
  await comm.ready;
  if (position) {
    comm.send("lev", position);
  }
  const [body] = await comm.messages.waitFor("lev");
  alreadyListening = false;
  prepare(JSON.parse(body));
}

// Location change notification
comm.messages.on("flv", function () {
  registerLevel(); // We want to strip the args.
  unload();
});

// The next connection puts us in the spawn region. If we were between levels
// already, whoever is waiting for the old one gets the new one instead.
comm.connection.on("disconnected", function () {
  registerLevel();
  unload();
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

// Bind initial startup handlers.
registerLevel();

export const load = (x: number, y: number) => {
  registerLevel(`${x}:${y}`);
};
export const canSlide = () => levelData.can_slide;
export const getTileset = () => levelData.tileset;
export const getHitmap = () => levelData.hitmap;
export const getTerrain = () => levelData.level;
export const getX = () => levelData.x;
export const getY = () => levelData.y;
export const getW = () => levelData.w;
export const getH = () => levelData.h;
export const getPortals = () => levelData.portals;
export const getWindowSize = () => ({ width: offsetW, height: offsetH });

export const on = levelEvents.endpoint().on;
