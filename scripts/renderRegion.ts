import * as fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

const USAGE = `Writes a PNG of a part of a region, as it is when somebody first comes in.

  node scripts/renderRegion.ts REGION [options] > out.png

  REGION               such as overworld,field:0:0
  --at X,Y             what to have in the middle, in tiles (the region's middle)
  --size WIDTHxHEIGHT  in tiles (27x17)
  --scale N            enlarges it, by a whole number (1)
  --coordinates        adds a grid with the coordinates of the tiles
  --wait SECONDS       lets everybody walk around for so long first (0)
  --time MS            how far along animations are (0)
  --timings            says how long everything took
`;

function fail(message: string): never {
  process.stderr.write(`${message}\n\n${USAGE}`);
  process.exit(1);
}

/** Two numbers with something in between. */
function pair(
  text: string,
  separator: string,
  option: string,
): [first: number, second: number] {
  const numbers = text.split(separator).map(Number);
  if (numbers.length !== 2 || !numbers.every(Number.isFinite)) {
    fail(`--${option} takes two numbers, such as 27${separator}17`);
  }
  return numbers as [number, number];
}

function positive(text: string, option: string): number {
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) {
    fail(`--${option} takes a number that is not negative`);
  }
  return number;
}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        at: { type: "string" },
        size: { type: "string", default: "27x17" },
        scale: { type: "string", default: "1" },
        coordinates: { type: "boolean", default: false },
        wait: { type: "string", default: "0" },
        time: { type: "string", default: "0" },
        timings: { type: "boolean", default: false },
      },
    });
  } catch (err) {
    fail((err as Error).message);
  }
}

const { values, positionals } = readArguments();
const [regionID] = positionals;
if (regionID === undefined || positionals.length > 1) {
  fail("Which region?");
}
if (process.stdout.isTTY) {
  fail("Send the picture to a file.");
}

// Logs go to the same place as the picture, so there can be none. The logger
// reads this once, when it is imported.
process.env["LOG_LEVEL"] = "silent";
const { getRegion, getRegionData } = await import("../src/regions.ts");
const { TILE } = await import("../src/shared/sheets.ts");
const { loadArt } = await import("../src/stills/art.ts");
const { encodePng } = await import("../src/stills/png.ts");
const { enlarge } = await import("../src/stills/raster.ts");
const { renderStill } = await import("../src/stills/still.ts");

const [columns, rows] = pair(values.size, "x", "size");
const size = {
  width: Math.round(columns * TILE),
  height: Math.round(rows * TILE),
};
if (size.width < 1 || size.height < 1) {
  fail("--size has to be larger than nothing");
}
const scale = positive(values.scale, "scale");
if (!Number.isInteger(scale) || scale < 1) {
  fail("--scale takes a whole number");
}

const region = getRegion(...getRegionData(regionID));
// Anything it cannot make sense of is the spawn region.
if (!region || region.id !== regionID) {
  region?.dispose();
  fail(`There is no region ${regionID}`);
}
const [x, y] =
  values.at === undefined
    ? [region.width / 2, region.height / 2]
    : pair(values.at, ",", "at");

await sleep(positive(values.wait, "wait") * 1000);

const started = performance.now();
const art = loadArt();
const loaded = performance.now();
const still = renderStill(region, art, {
  at: { x, y },
  size,
  time: positive(values.time, "time"),
  coordinates: values.coordinates,
});
const rendered = performance.now();
const png = encodePng(enlarge(still, scale));
const encoded = performance.now();
region.dispose();

fs.writeSync(process.stdout.fd, png);
if (values.timings) {
  const ms = (from: number, to: number) => `${(to - from).toFixed(1)} ms`;
  process.stderr.write(
    `art ${ms(started, loaded)}, picture ${ms(loaded, rendered)}, ` +
      `PNG ${ms(rendered, encoded)}, ${png.length} bytes\n`,
  );
}
