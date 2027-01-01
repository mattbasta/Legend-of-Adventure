// What a region is drawn on. docs/region-generation.md has the design.
//
// A generator is a function that is handed a canvas. It draws what is its
// own, cuts the canvas into smaller ones with `child`, and hands each of those
// to another function. Every canvas has its own (0, 0), so no function knows
// where on the region it is, and none can draw outside what it was given.

import type { Point } from "../geometry.ts";
import { Portal } from "./portal.ts";

/** A tile's number in its tileset. */
export type Tile = number;

/** What a canvas has to know about the tileset it is drawn in. */
export interface TileTable {
  /** The tiles that can be walked on. Every other one is a wall. */
  walkable: readonly Tile[];
}

/**
 * A tile table as it was written, but checked. Tables name whatever tiles
 * their tileset has, so this only makes sure of what a canvas relies on.
 */
export const tileTable = <Table extends TileTable>(table: Table): Table =>
  table;

/** A small picture: a counter, a window, the mat at a door. */
export interface Piece {
  readonly width: number;
  readonly height: number;
  /** Row after row. */
  readonly tiles: readonly Tile[];
}

/** A piece, from its rows. */
export function rows(...tileRows: Tile[][]): Piece {
  const width = tileRows[0]?.length ?? 0;
  if (tileRows.some((row) => row.length !== width)) {
    throw new Error("the rows of a piece are not all as long");
  }
  return { width, height: tileRows.length, tiles: tileRows.flat() };
}

/** A piece one tile wide, from the top down. */
export const column = (...tiles: Tile[]): Piece =>
  rows(...tiles.map((tile) => [tile]));

/** A piece that is one tile over and over. */
export const block = (width: number, height: number, tile: Tile): Piece =>
  rows(...Array.from({ length: height }, () => Array<Tile>(width).fill(tile)));

/**
 * Corners, edges and a middle, which between them fill a canvas of any size.
 * The corners are drawn once. The edges and the middle are repeated, in step
 * with the canvas's own (0, 0). Any part may be bigger than a tile: a room's
 * top edge is its border and four rows of back wall.
 */
export interface NinePatch {
  readonly topLeft: Piece;
  readonly top: Piece;
  readonly topRight: Piece;
  readonly left: Piece;
  readonly middle: Piece;
  readonly right: Piece;
  readonly bottomLeft: Piece;
  readonly bottom: Piece;
  readonly bottomRight: Piece;
}

const PARTS = [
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
 * A nine patch, from its parts or, where each part is one tile, from the nine
 * tiles as they are seen: three rows of three.
 */
export function ninePatch(
  parts: Record<keyof NinePatch, Tile | Piece> | readonly Tile[],
): NinePatch {
  const part = (name: keyof NinePatch, index: number): Piece => {
    const given = Array.isArray(parts)
      ? (parts as readonly Tile[])[index]
      : (parts as Record<keyof NinePatch, Tile | Piece>)[name];
    if (given === undefined) {
      throw new Error(`a nine patch needs a ${name}`);
    }
    return typeof given === "number" ? rows([given]) : given;
  };
  const patch = Object.fromEntries(
    PARTS.map((name, index) => [name, part(name, index)]),
  ) as unknown as NinePatch;

  const alike = (size: "width" | "height", ...names: (keyof NinePatch)[]) => {
    if (new Set(names.map((name) => patch[name][size])).size > 1) {
      throw new Error(`${names.join(", ")} differ in ${size}`);
    }
  };
  alike("height", "topLeft", "top", "topRight");
  alike("height", "bottomLeft", "bottom", "bottomRight");
  alike("width", "topLeft", "left", "bottomLeft");
  alike("width", "topRight", "right", "bottomRight");
  return patch;
}

/** How far each edge of a canvas is moved in. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** A part of a region that was given a name, in the region's coordinates. */
export interface Area {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A region as it is being drawn: its tiles, and what was declared on its
 * canvases along the way. Where the walls are is not drawn. It follows from
 * the tiles, through the tile table.
 */
export class Drawing {
  readonly width: number;
  readonly height: number;
  readonly tiles: Uint16Array;
  /** The ways out, in the order they were declared. */
  readonly portals: Portal[] = [];
  /** Every child canvas that was given a label. */
  readonly areas: Area[] = [];
  /** The whole of it. */
  readonly canvas: Canvas;

  /** The cells nothing may be put on, whatever their tile. */
  readonly reserved: Uint8Array;
  /** The cells that are a wall, whatever their tile. */
  readonly blocked: Uint8Array;
  readonly walkable: ReadonlySet<Tile>;

  constructor(
    width: number,
    height: number,
    table: TileTable,
    tiles: Uint16Array = new Uint16Array(width * height),
  ) {
    if (tiles.length !== width * height) {
      throw new RangeError(`${tiles.length} tiles for ${width} by ${height}`);
    }
    this.width = width;
    this.height = height;
    this.tiles = tiles;
    this.reserved = new Uint8Array(width * height);
    this.blocked = new Uint8Array(width * height);
    this.walkable = new Set(table.walkable);
    this.canvas = new Canvas(this, 0, 0, width, height);
  }

  /** Whether there is a wall here, x and y being the region's own. */
  isSolid(x: number, y: number): boolean {
    const index = y * this.width + x;
    return this.blocked[index] === 1 || !this.walkable.has(this.tiles[index]!);
  }
}

export class Canvas {
  readonly width: number;
  readonly height: number;

  readonly #drawing: Drawing;
  /** Where this canvas is on the region. */
  readonly #left: number;
  readonly #top: number;

  constructor(
    drawing: Drawing,
    left: number,
    top: number,
    width: number,
    height: number,
  ) {
    this.#drawing = drawing;
    this.#left = left;
    this.#top = top;
    this.width = width;
    this.height = height;
  }

  /**
   * A part of this canvas, with its own (0, 0). A negative `x` or `y` counts
   * from the far edge, so `child(0, -1, width, 1)` is the bottom row. Throws
   * if the part is not wholly on this canvas.
   */
  child(
    x: number,
    y: number,
    width: number,
    height: number,
    label?: string,
  ): Canvas {
    const left = this.#across(x, width);
    const top = this.#down(y, height);
    const child = new Canvas(
      this.#drawing,
      this.#left + left,
      this.#top + top,
      width,
      height,
    );
    if (label !== undefined) {
      this.#drawing.areas.push({
        label,
        x: child.#left,
        y: child.#top,
        width,
        height,
      });
    }
    return child;
  }

  /** This canvas with its edges moved in: all by as much, or each by its own. */
  inset(by: number | Partial<Insets>, label?: string): Canvas {
    const {
      top = 0,
      right = 0,
      bottom = 0,
      left = 0,
    } = typeof by === "number"
      ? { top: by, right: by, bottom: by, left: by }
      : by;
    return this.child(
      left,
      top,
      this.width - left - right,
      this.height - top - bottom,
      label,
    );
  }

  get(x: number, y: number): Tile {
    return this.#drawing.tiles[this.#index(x, y)]!;
  }

  set(x: number, y: number, tile: Tile): void {
    this.#drawing.tiles[this.#index(x, y)] = tile;
  }

  fill(tile: Tile): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        this.set(x, y, tile);
      }
    }
  }

  /** Draws a piece with its top left corner at `x`, `y`. */
  stamp(x: number, y: number, piece: Piece): void {
    const left = this.#across(x, piece.width);
    const top = this.#down(y, piece.height);
    for (let row = 0; row < piece.height; row++) {
      for (let col = 0; col < piece.width; col++) {
        this.set(left + col, top + row, piece.tiles[row * piece.width + col]!);
      }
    }
  }

  /**
   * Fills this canvas with a nine patch, and returns its middle as a child:
   * the floor of a room whose walls were just drawn.
   */
  fillNinePatch(patch: NinePatch, label?: string): Canvas {
    const insets: Insets = {
      top: patch.top.height,
      right: patch.right.width,
      bottom: patch.bottom.height,
      left: patch.left.width,
    };
    const { width, height } = this;
    if (
      width < insets.left + insets.right ||
      height < insets.top + insets.bottom
    ) {
      throw new RangeError(
        `a canvas of ${width} by ${height} is too small for the patch`,
      );
    }

    for (let y = 0; y < height; y++) {
      const band =
        y < insets.top ? "top" : y >= height - insets.bottom ? "bottom" : "";
      for (let x = 0; x < width; x++) {
        const side =
          x < insets.left ? "left" : x >= width - insets.right ? "right" : "";
        const part = patch[partName(band, side)];
        // Corners are drawn from their own corner. What lies between them
        // repeats from the canvas's, so that a pattern in an edge lines up
        // with the same pattern in the canvas next door.
        const col = side === "right" ? x - (width - insets.right) : x;
        const row = band === "bottom" ? y - (height - insets.bottom) : y;
        this.set(
          x,
          y,
          part.tiles[(row % part.height) * part.width + (col % part.width)]!,
        );
      }
    }
    return this.inset(insets, label);
  }

  /** Whether there is a wall here. */
  isSolid(x: number, y: number): boolean {
    const index = this.#index(x, y);
    const { width } = this.#drawing;
    return this.#drawing.isSolid(index % width, Math.floor(index / width));
  }

  /** Whether something could be put here: no wall, and not spoken for. */
  isFree(x: number, y: number): boolean {
    return !this.isSolid(x, y) && !this.#drawing.reserved[this.#index(x, y)];
  }

  /** Every free cell, row after row. */
  freeCells(): Point[] {
    const cells: Point[] = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.isFree(x, y)) {
          cells.push({ x, y });
        }
      }
    }
    return cells;
  }

  /** Nothing may be put on this canvas: it is the way through a door, say. */
  reserve(): void {
    this.#mark(this.#drawing.reserved, 1);
  }

  /**
   * All of this canvas is a wall, whatever is drawn on it now or later: the
   * grass between two headstones, which nobody can squeeze through.
   */
  block(): void {
    this.#mark(this.#drawing.blocked, 1);
  }

  /** Where the walls are on this canvas is up to its tiles again. */
  unblock(): void {
    this.#mark(this.#drawing.blocked, 0);
  }

  /**
   * Stepping onto this canvas takes you to `target`, which is a region id as
   * portals have always had it: `..` for the region this one is in. Whoever
   * arrives there is put at `arriveAt`, in that region's coordinates.
   */
  portal(target: string, arriveAt: Point = { x: 0, y: 0 }): void {
    this.#drawing.portals.push(
      new Portal(
        this.#left,
        this.#top,
        this.width,
        this.height,
        target,
        arriveAt.x,
        arriveAt.y,
      ),
    );
  }

  #mark(cells: Uint8Array, as: 0 | 1): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        cells[this.#index(x, y)] = as;
      }
    }
  }

  #index(x: number, y: number): number {
    const col = this.#left + this.#across(x, 1);
    const row = this.#top + this.#down(y, 1);
    return row * this.#drawing.width + col;
  }

  /** Where something `width` wide at `x` starts, which it has to fit from. */
  #across(x: number, width: number): number {
    return place(x, width, this.width, "across");
  }

  #down(y: number, height: number): number {
    return place(y, height, this.height, "down");
  }
}

function place(at: number, size: number, room: number, way: string): number {
  const start = at < 0 ? room + at : at;
  if (
    !Number.isInteger(at) ||
    !Number.isInteger(size) ||
    size < 0 ||
    start < 0 ||
    start + size > room
  ) {
    throw new RangeError(
      `${size} ${way} at ${at} does not fit on a canvas of ${room}`,
    );
  }
  return start;
}

function partName(
  band: "top" | "bottom" | "",
  side: "left" | "right" | "",
): keyof NinePatch {
  if (!band) {
    return side || "middle";
  }
  if (!side) {
    return band;
  }
  return `${band}${side === "left" ? "Left" : "Right"}`;
}
