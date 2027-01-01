// The reader of the town feature files as it was before towns were drawn on
// a canvas, kept word for word for test/legacyFields.test.ts. The files it
// reads are kept beside it.

import * as fs from "fs";
import * as path from "path";
import { Hitmap, Terrain } from "../../src/terrain.ts";
import { Portal } from "../../src/terrainGen/portal.ts";

export class FeatureTiles {
  name: string;
  height: number;
  width: number;

  tiles: Uint16Array;
  hitmap: Hitmap;

  portals: Set<Portal> = new Set();

  constructor(name: string, width: number, height: number) {
    this.name = name;
    this.height = height;
    this.width = width;

    this.tiles = new Uint16Array(height * width);
    this.hitmap = new Hitmap(width, height);
  }

  populateTiles(tileData: Array<Array<number>>) {
    for (let i = 0; i < this.height; i++) {
      for (let j = 0; j < this.width; j++) {
        this.tiles[i * this.width + j] = tileData[i]![j]!;
      }
    }
  }

  populateHitmap(hitmapData: Array<Array<boolean>>) {
    for (let i = 0; i < this.height; i++) {
      for (let j = 0; j < this.width; j++) {
        if (!hitmapData[i]![j]) {
          continue;
        }
        this.hitmap.set(j, i);
      }
    }
  }

  apply(terrain: Terrain, x: number, y: number) {
    for (let i = 0; i < this.height; i++) {
      for (let j = 0; j < this.width; j++) {
        terrain.tiles[(i + y) * terrain.width + x + j] =
          this.tiles[i * this.width + j]!;
      }
    }

    this.hitmap.apply(terrain.hitmap, x, y);

    for (const portal of this.portals.values()) {
      const constructedPortal = portal.offset(x, y);
      if (constructedPortal.target.endsWith(":I")) {
        constructedPortal.target = constructedPortal.target.replace(
          /:I$/,
          ":" + terrain.portals.size.toString(),
        );
      }
      terrain.portals.add(constructedPortal);
    }
  }
}

const cache: Record<string, FeatureTiles> = {};

const prefix = path.join(import.meta.dirname, "./legacyTilesets");

export function getFeatureTiles(name: string) {
  if (name in cache) {
    return cache[name]!;
  }

  const tileData = fs.readFileSync(`${prefix}/${name}.tiles`, "utf-8");
  const hitmapData = fs.readFileSync(`${prefix}/${name}.hitmap`, "utf-8");

  const tilesParsed = tileData.split(/\n/g).reduce(
    (acc, cur) => {
      if (!cur.trim()) {
        return acc;
      }
      acc.push(cur.split(" ").map((x) => parseInt(x, 10)));
      return acc;
    },
    [] as Array<Array<number>>,
  );

  const hitmapParsed = hitmapData.split(/\n/g).reduce(
    (acc, cur) => {
      if (!cur.trim()) {
        return acc;
      }
      acc.push(cur.split(" ").map((x) => !!parseInt(x, 10)));
      return acc;
    },
    [] as Array<Array<boolean>>,
  );

  const feature = new FeatureTiles(
    name,
    tilesParsed[0]!.length,
    tilesParsed.length,
  );
  feature.populateTiles(tilesParsed);
  feature.populateHitmap(hitmapParsed);

  const portalPath = `${prefix}/${name}.portals`;
  if (fs.existsSync(portalPath)) {
    const portalsData = fs.readFileSync(portalPath, "utf-8");
    for (const portalLine of portalsData.split("\n")) {
      if (!portalLine.trim()) {
        continue;
      }
      const [x, y, width, height, destID, destX, destY] = portalLine.split(" ");
      feature.portals.add(
        new Portal(
          Number(x),
          Number(y),
          Number(width),
          Number(height),
          destID!,
          Number(destX),
          Number(destY),
        ),
      );
    }
  }

  cache[name] = feature;
  return feature;
}
