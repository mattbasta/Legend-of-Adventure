// Every tile of `tileset_default` that a generator draws on a field, by name,
// but for the ground itself, whose tiles are in ../tilesets.ts. Tile numbers
// are written here and there and nowhere else, and so is which of them can be
// walked on. docs/region-generation.md has the design.

import { ninePatch, rows, tileTable, type Tile } from "../canvas.ts";
import { FIELD } from "../tilesets.ts";

/** Every tile from one to another, both included. */
const span = (from: Tile, to: Tile): Tile[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

// prettier-ignore
export const FIELDS = tileTable({
  /**
   * A road, whatever its shape. Its middle is what roads are laid in, and the
   * rest is where a road ends.
   */
  road: ninePatch([
    75, 76, 77,
    80, 81, 82,
    85, 86, 87,
  ]),
  /**
   * Where a road turns a corner round something that is not road, by which
   * corner of the tile that is at.
   */
  roadBends: { topLeft: 78, topRight: 79, bottomLeft: 83, bottomRight: 84 },

  /** A paved square round a lawn. One of the two things a town is built round. */
  plaza: rows(
    [90, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 92],
    [95, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 97],
    [95, 96, 99, 101, 101, 101, 101, 101, 101, 101, 101, 98, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 97, 21, 21, 21, 21, 21, 21, 21, 21, 95, 96, 97],
    [95, 96, 94, 91, 91, 91, 91, 91, 91, 91, 91, 93, 96, 97],
    [95, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 97],
    [100, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 102],
  ),

  /** A paved square with a well and some bushes. The other one. */
  well: rows(
    [90, 91, 91, 91, 91, 91, 91, 91, 91, 92],
    [95, 96, 96, 96, 96, 96, 96, 96, 96, 97],
    [95, 96, 96, 96, 96, 96, 96, 96, 96, 97],
    [95, 96, 107, 96, 96, 96, 96, 96, 96, 97],
    [95, 96, 96, 103, 104, 96, 96, 96, 105, 97],
    [95, 96, 96, 108, 109, 132, 96, 96, 106, 97],
    [95, 96, 96, 96, 96, 96, 96, 96, 96, 97],
    [95, 96, 96, 96, 96, 96, 96, 96, 96, 97],
    [95, 96, 96, 96, 96, 96, 96, 107, 96, 97],
    [100, 101, 101, 101, 101, 101, 101, 101, 101, 102],
  ),

  /** A clock tower, standing in a stretch of road. */
  clock: rows(
    [81, 81, 81, 81, 81],
    [81, 81, 81, 81, 81],
    [81, 81, 150, 81, 81],
    [81, 81, 155, 81, 81],
    [81, 81, 160, 81, 81],
    [81, 81, 81, 81, 81],
    [81, 81, 81, 81, 81],
  ),

  /** Graves, headstones and bits of fence on a lawn. */
  graveyard: rows(
    [21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21],
    [21, 21, 143, 148, 148, 148, 149, 21, 143, 149, 21, 21],
    [21, 21, 21, 21, 145, 21, 21, 21, 21, 21, 21, 21],
    [21, 140, 21, 21, 21, 21, 141, 21, 141, 21, 141, 21],
    [21, 21, 21, 140, 21, 21, 146, 21, 146, 21, 146, 21],
    [21, 21, 21, 21, 21, 21, 145, 21, 145, 21, 21, 21],
    [21, 143, 148, 149, 21, 21, 21, 21, 21, 21, 21, 21],
    [21, 21, 21, 21, 21, 21, 141, 21, 21, 21, 141, 21],
    [21, 21, 21, 21, 21, 21, 146, 21, 21, 21, 146, 21],
    [21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21],
  ),

  /** A house from the front, and the path to its door. */
  house: rows(
    [120, 120, 120, 120, 120, 120, 120],
    [125, 125, 125, 125, 125, 125, 125],
    [130, 130, 130, 130, 130, 130, 130],
    [136, 127, 137, 127, 137, 127, 138],
    [112, 133, 113, 133, 113, 133, 114],
    [117, 118, 118, 111, 118, 118, 119],
    [122, 123, 123, 116, 123, 123, 124],
    [110, 110, 110, 110, 115, 110, 110],
    [131, 131, 131, 131, 131, 131, 131],
    [131, 131, 131, 131, 131, 131, 131],
  ),

  /** A shop from the front, with its signs, and the path to its door. */
  shop: rows(
    [120, 120, 120, 120, 120, 120, 120, 120],
    [125, 125, 125, 125, 125, 125, 125, 125],
    [130, 130, 130, 130, 130, 130, 130, 130],
    [136, 137, 127, 137, 137, 127, 137, 138],
    [112, 113, 133, 113, 113, 133, 113, 114],
    [117, 118, 118, 144, 111, 118, 118, 119],
    [122, 123, 123, 123, 116, 123, 123, 124],
    [110, 110, 110, 115, 110, 110, 115, 110],
    [131, 131, 131, 131, 131, 131, 131, 131],
    [131, 131, 131, 131, 131, 131, 131, 131],
  ),

  /** Old paving with pillars, round stairs that go down. */
  dungeonEntrance: rows(
    [21, 161, 156, 156, 156, 156, 21],
    [156, 156, 156, 156, 156, 156, 156],
    [156, 156, 156, 156, 156, 156, 156],
    [156, 152, 156, 156, 156, 152, 156],
    [156, 157, 156, 151, 156, 157, 156],
    [156, 161, 156, 156, 161, 156, 156],
    [156, 156, 156, 156, 156, 156, 156],
    [21, 156, 156, 156, 161, 156, 21],
  ),

  walkable: [
    ...Object.values(FIELD.tiles),
    // Road.
    ...span(75, 87),
    // The paving of a plaza, and the weeds that grow on it.
    ...span(90, 102), 107,
    // The grass under a building's windows, and the path to its door.
    110, 131,
    // Graves that lie flat.
    140, 145,
    // The stairs down to a dungeon, and the paving round them.
    151, 156, 161,
  ],
});
