import * as assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import * as zlib from "node:zlib";

import { createEntity } from "../src/entities/registry.ts";
import { EntityType } from "../src/shared/entityType.ts";
import { SHEET_FILES, type SheetFile, sheetOf } from "../src/shared/sheets.ts";
import { loadArt, resample } from "../src/stills/art.ts";
import { paint } from "../src/stills/paint.ts";
import { decodePng, encodePng } from "../src/stills/png.ts";
import { createRaster, enlarge, type Raster } from "../src/stills/raster.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

/** An opaque picture without two pixels alike next to each other. */
function makeRaster(width: number, height: number): Raster {
  const raster = createRaster(width, height);
  for (let i = 0; i < width * height; i++) {
    raster.data.set(
      [(i * 89) % 256, (i * 47) % 256, (i * 13) % 256, 255],
      i * 4,
    );
  }
  return raster;
}

/** A PNG with the rows as they are given, filter and all. */
function makePng(
  { width, height }: { width: number; height: number },
  colorType: number,
  rows: number[][],
  { depth = 8, palette = [] as number[], alphas = [] as number[] } = {},
): Buffer {
  const chunk = (type: string, body: Uint8Array) => {
    const result = Buffer.alloc(body.length + 12);
    result.writeUInt32BE(body.length, 0);
    result.write(type, 4, "latin1");
    result.set(body, 8);
    return result;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([depth, colorType], 8);
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", header),
    ...(palette.length ? [chunk("PLTE", Buffer.from(palette))] : []),
    ...(alphas.length ? [chunk("tRNS", Buffer.from(alphas))] : []),
    chunk("IDAT", zlib.deflateSync(Buffer.from(rows.flat()))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("PNG files", () => {
  it("come back as they were written", () => {
    const raster = makeRaster(37, 21);
    assert.deepStrictEqual(decodePng(encodePng(raster)), raster);
  });

  it("are read whichever way their rows are filtered", () => {
    const raster = makeRaster(5, 5);
    const byte = (x: number, y: number) =>
      x < 0 || y < 0 ? 0 : raster.data[y * 20 + x]!;
    const rows = [0, 1, 2, 3, 4].map((filter, y) => [
      filter,
      ...Array.from({ length: 20 }, (_, x) => {
        const [a, b, c] = [byte(x - 4, y), byte(x, y - 1), byte(x - 4, y - 1)];
        const closest = [a, b, c].toSorted(
          (p, q) => Math.abs(a + b - c - p) - Math.abs(a + b - c - q),
        )[0]!;
        const predicted = [0, a, b, Math.floor((a + b) / 2), closest][filter]!;
        return (byte(x, y) - predicted + 512) % 256;
      }),
    ]);
    assert.deepStrictEqual(decodePng(makePng(raster, 6, rows)), raster);
  });

  it("are read with a palette, part of it transparent", () => {
    const file = makePng({ width: 3, height: 1 }, 3, [[0, 1, 0, 2]], {
      palette: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      alphas: [0, 100],
    });
    assert.deepStrictEqual(
      [...decodePng(file).data],
      [4, 5, 6, 100, 1, 2, 3, 0, 7, 8, 9, 255],
    );
  });

  it("are refused if they are of another kind, or broken", () => {
    const size = { width: 1, height: 1 };
    assert.throws(() => decodePng(Buffer.from("GIF89a")), /not a PNG/);
    assert.throws(() => decodePng(makePng(size, 0, [[0, 0]])), /color type 0/);
    assert.throws(
      () => decodePng(makePng(size, 2, [[0, 0, 0, 0]], { depth: 16 })),
      /16 bits/,
    );
    assert.throws(() => decodePng(makePng(size, 2, [[0, 0]])), /wrong length/);
  });
});

describe("resampling old sheets", () => {
  it("does every picture on its own, and makes up no colors", () => {
    // Two pictures of 3 by 3, which become 4 by 4.
    const image = makeRaster(6, 3);
    const source: SheetFile = {
      file: "x.png",
      columns: 2,
      rows: 1,
      resampledTo: { width: 4, height: 4 },
    };
    const result = resample(image, source);
    assert.deepStrictEqual([result.width, result.height], [8, 4]);
    const row = Array.from({ length: 8 }, (_, x) => result.data[x * 4]! / 89);
    assert.deepStrictEqual(
      row,
      [0, 1, 1, 2, 3, 4, 4, 5].map((i) => ((i * 89) % 256) / 89),
    );
  });

  it("leaves what the sheet is too short for transparent", () => {
    const image = makeRaster(4, 3);
    const result = resample(image, {
      file: "x.png",
      columns: 1,
      resampledTo: { width: 4, height: 4 },
    });
    const alphas = Array.from({ length: 4 }, (_, y) => result.data[y * 16 + 3]);
    assert.deepStrictEqual(alphas, [255, 255, 255, 0]);
  });
});

describe("new sheets", () => {
  it("are as large as they were drawn", () => {
    const source: SheetFile = { file: "x.png", columns: 3, rows: 4 };
    const sheet = sheetOf(source, { width: 72, height: 128 });
    assert.deepStrictEqual(sheet.cell, { width: 24, height: 32 });
  });

  it("are refused if they are not a whole number of pictures", () => {
    const people: SheetFile = { file: "x.png", columns: 3, rows: 4 };
    assert.throws(
      () => sheetOf(people, { width: 72, height: 127 }),
      /72 by 127/,
    );
    const tiles: SheetFile = { file: "x.png", columns: 5 };
    assert.throws(() => sheetOf(tiles, { width: 120, height: 255 }), /120 by/);
  });
});

describe("the game's art", () => {
  const art = loadArt();

  it("has as many pixels in every sheet as it says", () => {
    assert.deepStrictEqual([...art.sheets.keys()], Object.keys(SHEET_FILES));
    for (const [name, { columns, rows, cell }] of art.sheets) {
      const image = art.images.get(name)!;
      assert.strictEqual(image.width, columns * cell.width, name);
      assert.strictEqual(image.height, rows * cell.height, name);
    }
  });

  it("has every picture that an entity can have", () => {
    for (const type of Object.values(EntityType)) {
      // Which one somebody gets is up to chance.
      for (let seed = 0; seed < 40; seed++) {
        const entity = createEntity(type, new FakeRegion({ seed }));
        const image = entity?.snapshot().image;
        if (image === undefined) continue;
        assert.ok(art.sheets.has(image), `${type} is drawn with ${image}`);
      }
    }
  });

  it("has every tile of the golden regions", () => {
    const tilesets: Record<string, string> = {
      field: "tileset_default",
      dungeon: "tileset_dungeons",
      house: "tileset_interiors",
      shop: "tileset_interiors",
    };
    const directory = path.join(import.meta.dirname, "golden");
    // Beside each region's tiles is who is in it, which has no tiles.
    const files = fs
      .readdirSync(directory)
      .filter((it) => it.endsWith(".json") && !it.endsWith(".entities.json"));
    assert.strictEqual(files.length, 9);
    for (const file of files) {
      const text = fs.readFileSync(path.join(directory, file), "utf-8");
      const { tiles } = JSON.parse(text) as { tiles: number[] };
      const { columns, rows } = art.sheets.get(
        tilesets[/^[a-z]+/.exec(file)![0]]!,
      )!;
      assert.ok(Math.max(...tiles) < columns * rows, file);
    }
  });
});

describe("paint", () => {
  const images = new Map<string, Raster>([
    [
      "dots",
      {
        width: 2,
        height: 2,
        data: new Uint8Array(
          [
            [200, 0, 0, 255],
            [0, 200, 0, 255],
            [0, 0, 200, 255],
            [255, 255, 255, 51],
          ].flat(),
        ),
      },
    ],
  ]);
  const ground = {
    kind: "fill",
    color: { r: 100, g: 100, b: 100, a: 255 },
    x: 0,
    y: 0,
    width: 3,
    height: 2,
  } as const;
  const dots = { kind: "copy", sheet: "dots", width: 2, height: 2 } as const;
  const pixelsOf = ({ data }: Raster) =>
    Array.from({ length: data.length / 4 }, (_, i) =>
      [...data.subarray(i * 4, i * 4 + 4)].join(" "),
    );
  const GRAY = "100 100 100 255";

  it("copies pixels, and mixes those that are not opaque", () => {
    const copy = { ...dots, fromX: 0, fromY: 0, x: 1, y: 0 };
    const result = paint([ground, copy], { width: 3, height: 2 }, images);
    assert.deepStrictEqual(pixelsOf(result), [
      GRAY,
      "200 0 0 255",
      "0 200 0 255",
      // A fifth of the way from 100 to 255.
      GRAY,
      "0 0 200 255",
      "131 131 131 255",
    ]);
  });

  it("cuts off what sticks out, on any side", () => {
    const size = { width: 3, height: 2 };
    const at = (x: number, y: number) =>
      pixelsOf(
        paint([ground, { ...dots, fromX: 0, fromY: 0, x, y }], size, images),
      );
    assert.deepStrictEqual(at(-1, 1), [
      GRAY,
      GRAY,
      GRAY,
      "0 200 0 255",
      GRAY,
      GRAY,
    ]);
    assert.deepStrictEqual(at(2, -1), [
      GRAY,
      GRAY,
      "0 0 200 255",
      GRAY,
      GRAY,
      GRAY,
    ]);
  });

  it("throws for a sheet that there is not", () => {
    const copy = { ...dots, sheet: "none", fromX: 0, fromY: 0, x: 0, y: 0 };
    assert.throws(() => paint([copy], ground, images), /no such sheet: none/);
  });
});

describe("enlarge", () => {
  it("makes a square of every pixel", () => {
    const small = makeRaster(3, 2);
    const large = enlarge(small, 4);
    assert.deepStrictEqual([large.width, large.height], [12, 8]);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 12; x++) {
        const from = (Math.floor(y / 4) * 3 + Math.floor(x / 4)) * 4;
        assert.strictEqual(large.data[(y * 12 + x) * 4], small.data[from]);
      }
    }
  });
});
