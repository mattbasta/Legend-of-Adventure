import * as zlib from "node:zlib";

import { createRaster, type Raster } from "./raster.ts";

/**
 * Reads and writes PNG files, as far as the game has any use for it. Node can
 * do the hard part, which is the compression, so this needs no package.
 */

const SIGNATURE = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");

/** Color types, by their number in the file, and the bytes a pixel takes. */
const RGB = 2;
const PALETTE = 3;
const RGBA = 6;
const BYTES_PER_PIXEL: Readonly<Record<number, number>> = {
  [RGB]: 3,
  [PALETTE]: 1,
  [RGBA]: 4,
};

/**
 * Takes the kinds that our art comes in: 8 bits to a channel, in color or with a
 * palette, and not interlaced. Throws for any other.
 */
export function decodePng(file: Buffer): Raster {
  if (!file.subarray(0, SIGNATURE.length).equals(SIGNATURE)) {
    throw new Error("not a PNG file");
  }
  let header: Buffer | null = null;
  let palette: Buffer | null = null;
  let transparency: Buffer | null = null;
  const compressed: Buffer[] = [];
  for (let at = SIGNATURE.length; at < file.length;) {
    const length = file.readUInt32BE(at);
    const type = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") header = body;
    else if (type === "PLTE") palette = body;
    else if (type === "tRNS") transparency = body;
    else if (type === "IDAT") compressed.push(body);
    else if (type === "IEND") break;
    at += length + 12;
  }
  if (!header) {
    throw new Error("PNG file without a header");
  }

  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const depth = header[8]!;
  const colorType = header[9]!;
  const interlaced = header[12] !== 0;
  const size = BYTES_PER_PIXEL[colorType];
  if (
    size === undefined ||
    depth !== 8 ||
    interlaced ||
    (colorType === PALETTE && !palette) ||
    // One color that stands for transparent, which nothing of ours has.
    (colorType === RGB && transparency)
  ) {
    throw new Error(
      `cannot read this kind of PNG: color type ${colorType}, ${depth} bits` +
        (interlaced ? ", interlaced" : ""),
    );
  }

  const bytes = zlib.inflateSync(Buffer.concat(compressed));
  const stride = width * size;
  if (bytes.length !== (stride + 1) * height) {
    throw new Error("PNG file of the wrong length");
  }
  const rows = undoFilters(bytes, stride, height, size);

  const raster = createRaster(width, height);
  const { data } = raster;
  for (let pixel = 0; pixel < width * height; pixel++) {
    const from = pixel * size;
    const to = pixel * 4;
    if (colorType === PALETTE) {
      const index = rows[from]!;
      data.set(palette!.subarray(index * 3, index * 3 + 3), to);
      data[to + 3] = transparency?.[index] ?? 255;
    } else {
      data.set(rows.subarray(from, from + size), to);
      if (colorType === RGB) data[to + 3] = 255;
    }
  }
  return raster;
}

/** Rows are stored as differences from what is to the left and above. */
function undoFilters(
  bytes: Buffer,
  stride: number,
  height: number,
  size: number,
): Uint8Array {
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = bytes[y * (stride + 1)]!;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= size ? rows[row + x - size]! : 0;
      const above = y > 0 ? rows[row + x - stride]! : 0;
      const corner = x >= size && y > 0 ? rows[row + x - stride - size]! : 0;
      rows[row + x] =
        bytes[row + y + 1 + x]! + predict(filter, left, above, corner);
    }
  }
  return rows;
}

function predict(
  filter: number,
  left: number,
  above: number,
  corner: number,
): number {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return left;
    case 2:
      return above;
    case 3:
      return (left + above) >> 1;
    case 4: {
      // Whichever is closest to left + above - corner.
      const byLeft = Math.abs(above - corner);
      const byAbove = Math.abs(left - corner);
      const byCorner = Math.abs(left + above - 2 * corner);
      if (byLeft <= byAbove && byLeft <= byCorner) return left;
      return byAbove <= byCorner ? above : corner;
    }
    default:
      throw new Error(`no such PNG filter: ${filter}`);
  }
}

/** Writes a picture that has nothing transparent in it. */
export function encodePng({ width, height, data }: Raster): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = RGB;

  // Without filters, which make files of our art half as large again.
  const stride = width * 3 + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    let to = y * stride + 1;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      rows[to++] = data[from]!;
      rows[to++] = data[from + 1]!;
      rows[to++] = data[from + 2]!;
    }
  }
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    // A tenth larger than by default, in a third of the time.
    chunk("IDAT", zlib.deflateSync(rows, { level: 3 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type: string, body: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(type, "latin1"), body]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(zlib.crc32(named));
  return Buffer.concat([length, named, checksum]);
}
