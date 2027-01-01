import { DIGIT_SHEET, GLYPH_SHEET, type Sheets } from "./sheets.ts";

/**
 * Text on the grid: names, one pixel of the font to one of the art.
 *
 * It is drawn from a sheet like everything else, since drawing with the font
 * itself blurs in a browser and is impossible in Node. The sheet and `ADVANCES`
 * come from scripts/bakeGlyphs.html. It has the printable part of ASCII, which
 * is all a name can have, in white and then once more in black.
 */

const FIRST = 32;
/** How far each character moves the next one along. A digit each, in base 36. */
const ADVANCES = Array.from(
  "22576a73443734266466666666237776666666666466686666666668666464353766666662562866666676686665257",
  (digit) => parseInt(digit, 36),
);
const UNKNOWN = "?".charCodeAt(0) - FIRST;

/** How far capitals reach above the baseline, and the sheet's cells do. */
export const CAP_HEIGHT = 7;
const ASCENT = 8;

export const Ink = { white: 0, black: 1 } as const;
export type Ink = (typeof Ink)[keyof typeof Ink];

/** Part of a sheet, and where it goes. Everything is in whole art pixels. */
export interface Copy {
  readonly kind: "copy";
  readonly sheet: string;
  readonly fromX: number;
  readonly fromY: number;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
}

/** What a character is in the sheet. One that is not in there is a `?`. */
const indexesOf = (text: string): number[] =>
  Array.from(text, (character) => {
    const index = character.codePointAt(0)! - FIRST;
    return index >= 0 && index < ADVANCES.length ? index : UNKNOWN;
  });

export const textWidth = (text: string): number =>
  // The last one needs no gap after it.
  Math.max(
    indexesOf(text).reduce((width, index) => width + ADVANCES[index]!, -1),
    0,
  );

/** Writes `text` from `x` on, with its baseline right above the row `y`. */
export function write(
  text: string,
  x: number,
  y: number,
  ink: Ink,
  sheets: Sheets,
): Copy[] {
  const sheet = sheets.get(GLYPH_SHEET);
  if (!sheet) return [];
  const { columns, rows, cell } = sheet;
  const copies: Copy[] = [];
  for (const index of indexesOf(text)) {
    if (index !== 0) {
      const row = Math.floor(index / columns) + (ink * rows) / 2;
      copies.push({
        kind: "copy",
        sheet: GLYPH_SHEET,
        fromX: (index % columns) * cell.width,
        fromY: row * cell.height,
        ...cell,
        x,
        y: y - ASCENT,
      });
    }
    x += ADVANCES[index]!;
  }
  return copies;
}

/** Writes a whole number with its middle at `middle`, from the row `y` down. */
export function writeNumber(
  number: number,
  middle: number,
  y: number,
  sheets: Sheets,
): Copy[] {
  const sheet = sheets.get(DIGIT_SHEET);
  if (!sheet) return [];
  const { cell } = sheet;
  const digits = String(number);
  const x = middle - Math.floor((digits.length * cell.width) / 2);
  return Array.from(digits, (digit, i) => ({
    kind: "copy",
    sheet: DIGIT_SHEET,
    fromX: Number(digit) * cell.width,
    fromY: 0,
    ...cell,
    x: x + i * cell.width,
    y,
  }));
}
