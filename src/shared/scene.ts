import {
  CAP_HEIGHT,
  type Copy,
  Ink,
  textWidth,
  write,
  writeNumber,
} from "./glyphs.ts";
import type { EntityRecord, Heading, LevelData } from "./messages.ts";
import { type Sheet, type Sheets, type Size, TILE } from "./sheets.ts";

/**
 * What a part of a region looks like: a list of what to paint, in order.
 *
 * This is where positions in tiles, which are fractions, become whole art
 * pixels. Whoever paints the scene only copies pixels, and has nothing left to
 * round, scale or decide. That is how the server and the browser can come to the
 * same picture. See docs/pixel-grid.md.
 *
 * It needs nothing from Node or a browser, and the same input always gives the
 * same scene.
 */

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Color {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** From 0 to 255, like the others. */
  readonly a: number;
}

/** A rectangle of one color. */
export interface Fill {
  readonly kind: "fill";
  readonly color: Color;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Positions are from the top left of the view, and may be outside of it. */
export type Paint = Copy | Fill;

/** Which part of a level to show, in art pixels from the level's top left. */
export interface View extends Size {
  readonly left: number;
  readonly top: number;
}

type Level = Pick<LevelData, "w" | "h" | "tileset" | "level">;

export interface SceneInput {
  readonly level: Level;
  /** Everybody there is. Those out of view are left out here. */
  readonly entities: Iterable<EntityRecord>;
  readonly view: View;
  /** In milliseconds, from any moment. Decides how far along animations are. */
  readonly time: number;
  readonly sheets: Sheets;
}

/** What there is around a level, which is the color of the page. */
const NOTHING: Color = { r: 34, g: 34, b: 34, a: 255 };

/**
 * A view of this size with `at` in the middle, or as close to it as the edges of
 * the level allow. A level that is smaller than the view is in the middle of it.
 *
 * `at` is rounded by itself, just as an entity there would be. That keeps
 * whoever is followed on the same spot of the screen while they walk.
 */
export function viewAround(
  at: Point,
  { width, height }: Size,
  { w, h }: Pick<LevelData, "w" | "h">,
): View {
  const start = (middle: number, size: number, whole: number) =>
    size > whole
      ? Math.floor((whole - size) / 2)
      : Math.min(Math.max(middle - Math.floor(size / 2), 0), whole - size);
  return {
    left: start(Math.round(at.x * TILE), width, w * TILE),
    top: start(Math.round(at.y * TILE), height, h * TILE),
    width,
    height,
  };
}

/** What to paint, from the back to the front. */
export function paintScene(input: SceneInput): Paint[] {
  const { level, entities, view, time, sheets } = input;
  const { width, height } = view;
  const paints: Paint[] = [
    { kind: "fill", color: NOTHING, x: 0, y: 0, width, height },
    ...paintTerrain(level, view, sheets),
  ];
  // Whoever stands further down is in front.
  for (const entity of [...entities].sort((a, b) => a.y - b.y)) {
    paints.push(...paintEntity(entity, view, time, sheets));
  }
  return paints.filter((paint) => isInView(paint, view));
}

const isInView = ({ x, y, width, height }: Paint, view: Size): boolean =>
  x + width > 0 && y + height > 0 && x < view.width && y < view.height;

/** One of the pictures of a sheet, counted by row. Null if it has no such. */
function copyCell(
  sheets: Sheets,
  name: string,
  index: number,
  x: number,
  y: number,
): Copy | null {
  const sheet = sheets.get(name);
  if (!sheet || !(index >= 0 && index < sheet.columns * sheet.rows)) {
    return null;
  }
  const { columns, cell } = sheet;
  return {
    kind: "copy",
    sheet: name,
    fromX: (index % columns) * cell.width,
    fromY: Math.floor(index / columns) * cell.height,
    ...cell,
    x,
    y,
  };
}

/** The tiles that are at least partly in view. */
function tilesInView({ w, h }: Pick<LevelData, "w" | "h">, view: View) {
  return {
    left: Math.max(Math.floor(view.left / TILE), 0),
    top: Math.max(Math.floor(view.top / TILE), 0),
    right: Math.min(Math.ceil((view.left + view.width) / TILE), w),
    bottom: Math.min(Math.ceil((view.top + view.height) / TILE), h),
  };
}

function* paintTerrain(level: Level, view: View, sheets: Sheets) {
  const { left, top, right, bottom } = tilesInView(level, view);
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const tile = copyCell(
        sheets,
        level.tileset,
        level.level[y]![x]!,
        x * TILE - view.left,
        y * TILE - view.top,
      );
      if (tile) yield tile;
    }
  }
}

// ----- entities -----------------------------------------------------------

/** What an entity looks like if it does not say. */
const DEFAULT_SHEETS = {
  avatar: "avatar",
  animal: null,
  item: "items",
  chest: "chest",
} satisfies Record<NonNullable<EntityRecord["proto"]>, string | null>;

/** How long somebody who walks stays in the same pose. */
const POSE_MS = 180;
const STANDING = 1;
const WALKING = [2, 0] as const;

/** Sideways wins over up and down, for those who walk both ways at once. */
function rowOf([x, y]: Heading): number {
  if (x < 0) return 1;
  if (x > 0) return 2;
  return y < 0 ? 3 : 0;
}

function pictureOf(entity: EntityRecord, sheet: Sheet, time: number): number {
  const { proto, direction = [0, 1], velocity = [0, 0], clip } = entity;
  if (proto === "avatar" || proto === "animal") {
    const walking = velocity[0] !== 0 || velocity[1] !== 0;
    const pose = walking
      ? WALKING[Math.floor(time / POSE_MS) % WALKING.length]!
      : STANDING;
    return rowOf(direction) * sheet.columns + pose;
  }
  if (!clip || sheet.clipCell === undefined) return 0;
  const column = Math.floor(clip.x / sheet.clipCell);
  const row = Math.floor(clip.y / sheet.clipCell);
  return row * sheet.columns + column;
}

/** How far things bob up and down, and shake from side to side. */
const SWAY = TILE / 10;
const TURN = 2 * Math.PI;

const MOVEMENTS: Record<
  NonNullable<EntityRecord["movement"]>,
  (time: number) => Point
> = {
  itemHover: (time) => ({
    x: 0,
    y: -SWAY * (Math.sin((time / 1000) * TURN) + 1),
  }),
  sheepBounce: (time) => ({
    x: 0,
    y: -SWAY * Math.abs(Math.sin((time / 500) * TURN)),
  }),
  // Without any rhythm to speak of, but the same at the same time.
  shake: (time) => ({
    x: SWAY * Math.sin(time * 1.7),
    y: SWAY * Math.sin(time * 2.3 + 1),
  }),
};

function paintEntity(
  entity: EntityRecord,
  view: View,
  time: number,
  sheets: Sheets,
): Paint[] {
  const { proto, nametag } = entity;
  const name = entity.image ?? (proto ? DEFAULT_SHEETS[proto] : null);
  const sheet = name ? sheets.get(name) : undefined;
  if (!name || !sheet) return [];

  const movement =
    entity.movement === undefined && proto === "item"
      ? "itemHover"
      : entity.movement;
  const offset = movement ? MOVEMENTS[movement](time) : { x: 0, y: 0 };

  // The picture is as large as it was drawn, and not as the entity is. It
  // stands on the bottom of the entity, in the middle. The position is rounded
  // on its own, so that the same rounding as in `viewAround` applies.
  const { width, height } = sheet.cell;
  const x =
    Math.round(entity.x * TILE) +
    Math.round((entity.width * TILE - width) / 2) +
    Math.round(offset.x) -
    view.left;
  const y =
    Math.round(entity.y * TILE) - height + Math.round(offset.y) - view.top;

  const picture = copyCell(sheets, name, pictureOf(entity, sheet, time), x, y);
  return [
    ...(picture ? [picture] : []),
    ...(nametag
      ? paintNametag(nametag, x + Math.floor(width / 2), y, sheets)
      : []),
  ];
}

const SHADE: Color = { r: 0, g: 0, b: 0, a: 51 };
/** The room between a name and whoever has it. */
const NAMETAG_GAP = 10;

/** A name with its middle at `middle`, above whatever is at `bottom`. */
function paintNametag(
  name: string,
  middle: number,
  bottom: number,
  sheets: Sheets,
): Paint[] {
  const width = textWidth(name);
  const x = middle - Math.floor(width / 2);
  const baseline = bottom - NAMETAG_GAP;
  return [
    {
      kind: "fill",
      color: SHADE,
      x: x - 5,
      y: baseline - CAP_HEIGHT - 4,
      width: width + 10,
      height: CAP_HEIGHT + 9,
    },
    ...write(name, x + 1, baseline + 1, Ink.black, sheets),
    ...write(name, x, baseline, Ink.white, sheets),
  ];
}

// ----- coordinates --------------------------------------------------------

const LINE: Color = { r: 255, g: 255, b: 255, a: 56 };
const LABEL_SHADE: Color = { r: 0, g: 0, b: 0, a: 160 };
/** Room for two digits, as no level has a hundredth row. */
const LABEL_WIDTH = 16;
const LABEL_HEIGHT = 11;

/**
 * Lines between the tiles, and the number of each column and row along the top
 * and the left. Goes on top of a scene, for somebody who has to say where in it
 * something is. Players never see it.
 */
export function paintCoordinates(
  level: Pick<LevelData, "w" | "h">,
  view: View,
  sheets: Sheets,
): Paint[] {
  const { left, top, right, bottom } = tilesInView(level, view);
  const atX = (tile: number) => tile * TILE - view.left;
  const atY = (tile: number) => tile * TILE - view.top;
  const paints: Paint[] = [];

  // Where the level is, as far as it is in view.
  const startX = Math.max(atX(left), 0);
  const startY = Math.max(atY(top), 0);
  const width = Math.min(atX(right), view.width) - startX;
  const height = Math.min(atY(bottom), view.height) - startY;
  const fill = (
    color: Color,
    x: number,
    y: number,
    fillWidth: number,
    fillHeight: number,
  ) =>
    paints.push({
      kind: "fill",
      color,
      x,
      y,
      width: fillWidth,
      height: fillHeight,
    });

  for (let x = left; x < right; x++) fill(LINE, atX(x), startY, 1, height);
  for (let y = top; y < bottom; y++) fill(LINE, startX, atY(y), width, 1);

  const label = (tile: number, middle: number, y: number) => {
    const shade = middle - LABEL_WIDTH / 2;
    fill(LABEL_SHADE, shade, y, LABEL_WIDTH, LABEL_HEIGHT);
    paints.push(...writeNumber(tile, middle, y + 2, sheets));
  };
  const half = TILE / 2;
  for (let x = left; x < right; x++) label(x, atX(x) + half, startY);
  for (let y = top; y < bottom; y++) {
    const labelTop = atY(y) + half - Math.floor(LABEL_HEIGHT / 2);
    // Not over the numbers of the columns.
    if (labelTop < startY + LABEL_HEIGHT) continue;
    label(y, startX + LABEL_WIDTH / 2, labelTop);
  }
  return paints.filter((paint) => isInView(paint, view));
}
