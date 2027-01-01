/**
 * The sheets of pictures the game is drawn from: what is in them and how large
 * it comes out.
 *
 * Sizes are in art pixels, one of which is one pixel of a finished picture
 * before anything enlarges it. See docs/pixel-grid.md.
 *
 * Used by the server and meant for the browser too, so nothing in here may need
 * either one.
 */

/** Art pixels per tile, across and down. */
export const TILE = 24;

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A sheet as it is on disk. */
export interface SheetFile {
  /** Under `www/`. */
  readonly file: string;
  /** How many pictures there are to a row. */
  readonly columns: number;
  /** How many rows. Tiles leave it out: they are square, and fill the sheet. */
  readonly rows?: number;
  /**
   * How large each picture becomes, for art from before the grid. It is
   * resampled when it is loaded, which looks rough. Art drawn for the grid
   * leaves this out, and is used pixel for pixel, at whatever size it is.
   */
  readonly resampledTo?: Size;
  /**
   * How far apart pictures are in the numbers of an entity's `clip`. The server
   * says those in the pixels of the old sheets, whatever they look like now.
   */
  readonly clipCell?: number;
}

/** A sheet that is ready to be drawn from. */
export interface Sheet {
  readonly columns: number;
  readonly rows: number;
  /** The size of one picture, in art pixels. */
  readonly cell: Size;
  readonly clipCell?: number;
}
export type Sheets = ReadonlyMap<string, Sheet>;

const ONE_TILE: Size = { width: TILE, height: TILE };

const tiles = (name: string): SheetFile => ({
  file: `images/tilesets/${name}.png`,
  columns: 5,
  resampledTo: ONE_TILE,
});
/** A row for each way to look, with the one standing still in the middle. */
const character = (name: string): SheetFile => ({
  file: `images/${name}.png`,
  columns: 3,
  rows: 4,
  resampledTo: ONE_TILE,
});

export const GLYPH_SHEET = "glyphs";
export const DIGIT_SHEET = "digits";

/**
 * Every sheet, by the name that messages use. To replace one, put the new file
 * in place and take away its `resampledTo`.
 */
export const SHEET_FILES: Readonly<Record<string, SheetFile>> = {
  tileset_default: tiles("default"),
  tileset_dungeons: tiles("dungeons"),
  tileset_interiors: tiles("interiors"),

  avatar: character("avatar"),
  old_woman1: character("old_woman1"),
  old_woman2: character("old_woman2"),
  homely1: character("homely1"),
  homely2: character("homely2"),
  homely3: character("homely3"),
  child1: character("child1"),
  child2: character("child2"),
  soldier1: character("soldier1"),
  soldier2: character("soldier2"),
  soldier3: character("soldier3"),
  trader: character("npc"),
  bully: character("bully"),
  sheep: character("sheep"),
  wolf: character("wolf"),
  zombie: character("zombie"),
  death_waker: character("death_waker"),

  items: {
    file: "images/items.png",
    columns: 19,
    rows: 15,
    // Half their size, which is also what they have in the browser.
    resampledTo: { width: 12, height: 12 },
    clipCell: 24,
  },
  chest: {
    file: "images/chest.png",
    columns: 1,
    rows: 1,
    resampledTo: ONE_TILE,
    clipCell: 32,
  },
  pots: {
    file: "images/pots.png",
    columns: 1,
    rows: 4,
    resampledTo: ONE_TILE,
    clipCell: 32,
  },

  /** What glyphs.ts writes with. */
  [GLYPH_SHEET]: { file: "fonts/PixelifySans-11.png", columns: 19, rows: 10 },
  /** From 0 to 9. In the font of the names, a 5 is easily taken for a 9. */
  [DIGIT_SHEET]: { file: "images/digits.png", columns: 10, rows: 1 },
};

/** Where the pictures are in a file of this size, in the file's own pixels. */
export function cellsOf(
  { columns, rows }: SheetFile,
  { width, height }: Size,
): { rows: number; cell: Size } {
  const cellWidth = width / columns;
  if (rows === undefined) {
    return {
      // The last one counts even if it is cut off, as in interiors.png.
      rows: Math.ceil(height / cellWidth),
      cell: { width: cellWidth, height: cellWidth },
    };
  }
  return { rows, cell: { width: cellWidth, height: height / rows } };
}

/** The sheet that a file of this size makes, once it has been resampled. */
export function sheetOf(source: SheetFile, size: Size): Sheet {
  const { rows, cell } = cellsOf(source, size);
  const { columns, resampledTo, clipCell } = source;
  const isWhole =
    Number.isInteger(cell.width) &&
    Number.isInteger(cell.height) &&
    cell.height * rows === size.height;
  if (!resampledTo && !isWhole) {
    throw new Error(
      `${source.file} is ${size.width} by ${size.height}, which does not ` +
        `divide into ${columns} by ${rows} pictures`,
    );
  }
  return {
    columns,
    rows,
    cell: resampledTo ?? cell,
    ...(clipCell !== undefined && { clipCell }),
  };
}
