import { describe, it } from "node:test";
import * as assert from "assert";

import * as pairing from "../src/terrainGen/pairing.ts";
import { NoiseGenerator } from "../src/terrainGen/perlin.ts";
import { type Ground, round, settle } from "../src/terrainGen/rounding.ts";
import { FIELD } from "../src/terrainGen/tilesets.ts";

/** Ground from a drawing with a digit, the level, for every cell. */
function ground(...rows: string[]): Ground {
  return {
    tiles: Uint16Array.from(rows.join(""), Number),
    width: rows[0]!.length,
    height: rows.length,
  };
}

const drawing = ({ tiles, width, height }: Ground) =>
  Array.from({ length: height }, (_, y) =>
    tiles.slice(y * width, (y + 1) * width).join(""),
  );

const settled = (...rows: string[]) => {
  const result = ground(...rows);
  settle(result, FIELD);
  return drawing(result);
};

/**
 * The levels at the corners of each tile. Grass is the same tile at level 5
 * and at level 7, so every level is made 5 there.
 */
const cornersOf = new Map(
  Object.entries(FIELD.tiles).map(([paired, tile]) => [
    tile,
    pairing
      .unpairTileset(Number(paired))
      .map((level) => (level === 7 ? 5 : level)),
  ]),
);

/** Where two tiles next to each other show different ground on their edge. */
function brokenEdges({ tiles, width, height }: Ground) {
  const broken: string[] = [];
  const corners = (x: number, y: number) => {
    const found = cornersOf.get(tiles[y * width + x]!);
    assert.ok(found, `${tiles[y * width + x]} at ${x}, ${y} is not ground`);
    return found;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [, topRight, bottomLeft, bottomRight] = corners(x, y);
      if (x + 1 < width) {
        const right = corners(x + 1, y);
        if (topRight !== right[0] || bottomRight !== right[2]) {
          broken.push(`right of ${x}, ${y}`);
        }
      }
      if (y + 1 < height) {
        const below = corners(x, y + 1);
        if (bottomLeft !== below[0] || bottomRight !== below[1]) {
          broken.push(`below ${x}, ${y}`);
        }
      }
    }
  }
  return broken;
}

describe("rounding", () => {
  it("draws the corners of a patch as corners", () => {
    // Grass on dirt. The top right corner used to be a whole edge (tile 5): a
    // spike of grass that stood on the corner.
    const patch = ground("444444", "445544", "445544", "444444", "444444");
    round(patch, FIELD);
    const { tiles, width } = patch;
    const rows = Array.from({ length: patch.height }, (_, y) =>
      Array.from(tiles.slice(y * width, (y + 1) * width)),
    );
    assert.deepStrictEqual(rows, [
      [6, 6, 6, 6, 6, 6],
      [6, 6, 9, 11, 8, 6],
      [6, 6, 7, 21, 5, 6],
      [6, 6, 4, 1, 3, 6],
      [6, 6, 6, 6, 6, 6],
    ]);
  });

  it("draws steps without a gap or a spike", () => {
    for (const steps of [
      ["555444", "555444", "555544", "555554", "555555"],
      ["444555", "444555", "445555", "455555", "555555"],
      ["555555", "555554", "555544", "555444", "555444"],
      ["555555", "455555", "445555", "444555", "444555"],
    ]) {
      const result = ground(...steps);
      round(result, FIELD);
      assert.deepStrictEqual(brokenEdges(result), [], steps.join("/"));
    }
  });

  it("makes tiles agree on their edges all over the world", () => {
    const noise = new NoiseGenerator(125);
    const size = 100;
    // (-12, -9) has the most ground below the lowest level with art, and
    // (12, -4) and (-4, 7) a lot of it. (1, 0) has some above the highest.
    const regions = [
      [-12, -9],
      [12, -4],
      [-4, 7],
    ];
    for (let y = -3; y <= 3; y++) {
      for (let x = -3; x <= 3; x++) {
        regions.push([x, y]);
      }
    }
    for (const [x, y] of regions as Array<[number, number]>) {
      const tiles = new Uint16Array(size * size);
      noise.fillGrid(x * size, y * size, tiles, size, size);
      const region = { tiles, width: size, height: size };
      round(region, FIELD);
      assert.deepStrictEqual(brokenEdges(region), [], `region ${x}, ${y}`);
    }
  });

  it("finds a tile for any ground, however rough", () => {
    // Nothing like the noise, but it has every shape there is.
    let seed = 1;
    for (let run = 0; run < 50; run++) {
      const rough = {
        tiles: Uint16Array.from({ length: 400 }, () => {
          seed = (seed * 48271) % 2147483647;
          return seed % 11;
        }),
        width: 20,
        height: 20,
      };
      round(rough, FIELD);
      assert.deepStrictEqual(brokenEdges(rough), []);
    }
  });
});

describe("settling the ground", () => {
  it("leaves ground alone that the art can show", () => {
    for (const rows of [
      ["4444444", "4455544", "4455544", "4445544", "4444444"],
      ["3344556677", "3344556677", "3344556677"],
    ]) {
      assert.deepStrictEqual(settled(...rows), rows);
    }
  });

  it("uses the nearest level that has art", () => {
    assert.deepStrictEqual(settled("0123"), ["3333"]);
    assert.deepStrictEqual(settled("8999"), ["8888"]);
  });

  it("removes strips and dots that would only show as whiskers", () => {
    const strip = (level: number, around: number) => {
      const row = String(around).repeat(6);
      const across = around + String(level).repeat(4) + around;
      const dot = `${around}${around}${level}${around}${around}${around}`;
      assert.deepStrictEqual(
        settled(row, across, row, dot, row, row),
        [row, row, row, row, row, row],
        `${level} in ${around}`,
      );
    };
    strip(4, 3);
    strip(5, 4);
    strip(5, 6);
    strip(7, 6);
    strip(7, 8);
  });

  it("takes a narrow tip off a patch and leaves the rest", () => {
    assert.deepStrictEqual(
      settled("44444", "44544", "44544", "45554", "45554", "44444"),
      ["44444", "44444", "44444", "45554", "45554", "44444"],
    );
  });

  it("removes slivers that have patches touching at their ends", () => {
    // Without the grass in the middle, the patches of grass around it would
    // touch the ones of dark grass at a corner, and there is no tile for that.
    const rows = [
      "66665566",
      "66665566",
      "66656666",
      "66566666",
      "55666666",
      "55666666",
    ];
    assert.deepStrictEqual(settled(...rows), [
      "66665566",
      "66665566",
      "66666666",
      "66666666",
      "55666666",
      "55666666",
    ]);
  });

  it("keeps strips that show as ground of their own", () => {
    for (const [level, around] of [
      [3, 4],
      [4, 5],
      [6, 5],
      [6, 7],
      [8, 7],
    ]) {
      const row = String(around).repeat(6);
      const strip = around + String(level).repeat(3) + around + around;
      const rows = [row, row, strip, row, row];
      assert.deepStrictEqual(settled(...rows), rows, `${level} in ${around}`);
    }
  });

  it("keeps a strip between a lower and a higher level", () => {
    // There is no tile for dirt next to dark grass, so the grass has to stay.
    const rows = ["444566", "444566", "444566"];
    assert.deepStrictEqual(settled(...rows), rows);
  });

  it("does not leave patches touching at a corner without a tile for it", () => {
    assert.deepStrictEqual(settled("4433", "4433", "3344", "3344"), [
      "4433",
      "4433",
      "3333",
      "3333",
    ]);
    // The rim is the lower level here, so that is what makes way.
    assert.deepStrictEqual(settled("6655", "6655", "5566", "5566"), [
      "6655",
      "6666",
      "5566",
      "5566",
    ]);
    assert.deepStrictEqual(settled("8877", "8877", "7788", "7788"), [
      "8877",
      "8888",
      "7788",
      "7788",
    ]);
    // Dirt and grass do have one.
    const grass = ["5544", "5544", "4455", "4455"];
    assert.deepStrictEqual(settled(...grass), grass);
  });

  it("puts a level in between two that are too far apart", () => {
    assert.deepStrictEqual(settled("333666", "333666", "333666"), [
      "333456",
      "333456",
      "333456",
    ]);
  });
});
