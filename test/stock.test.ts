import * as assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

import { checkItemCode } from "../src/entities/item.ts";
import * as rng from "../src/rng.ts";
import { SHEET_FILES } from "../src/shared/sheets.ts";
import { decodePng } from "../src/stills/png.ts";
import { chestContents, potSecret } from "../src/terrainGen/buildings/stock.ts";

const { file, clipCell = 0 } = SHEET_FILES["items"]!;
const sheet = decodePng(
  fs.readFileSync(path.join(import.meta.dirname, "..", "www", file)),
);

/** Whether anything is drawn for an item, or it would be there but unseen. */
function hasPicture(code: string): boolean {
  const { column, row } = checkItemCode(code);
  for (let y = row * clipCell; y < (row + 1) * clipCell; y++) {
    for (let x = column * clipCell; x < (column + 1) * clipCell; x++) {
      if (sheet.data[(y * sheet.width + x) * 4 + 3]) {
        return true;
      }
    }
  }
  return false;
}

/** An item without the level of it, if it is a weapon. */
const kindOf = (code: string) => code.split(".").slice(0, 2).join(".");

const numbered = (letter: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${letter}${i}`);

describe("what is found in chests and pots", () => {
  const r = new rng.MT(1);
  const inChests = new Set<string>();
  const inPots = new Set<string>();
  for (let i = 0; i < 2_000; i++) {
    for (const code of chestContents(r).holds) {
      inChests.add(kindOf(code));
    }
    const secret = potSecret(r);
    if (secret && "item" in secret) {
      inPots.add(kindOf(secret.item));
    }
  }

  it("can all be seen", () => {
    const unseen = [...inChests, ...inPots].filter((kind) => {
      const code = kind.startsWith("w") ? `${kind}.1` : kind;
      return !hasPicture(code);
    });
    assert.deepStrictEqual(unseen, []);
  });

  it("is every food, every potion and every sword that can be", () => {
    const swords = "plain forged sharp broad old leg fla agile bane ench evil"
      .split(" ")
      .map((prefix) => `wsw.${prefix}`);
    const all = [...numbered("f", 9), ...numbered("p", 10), ...swords].sort();
    assert.deepStrictEqual([...inChests].sort(), all);
    assert.deepStrictEqual([...inPots].sort(), all);
  });
});
