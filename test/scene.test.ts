import * as assert from "node:assert";
import { describe, it } from "node:test";

import { textWidth } from "../src/shared/glyphs.ts";
import type { EntityRecord, Heading } from "../src/shared/messages.ts";
import {
  type Paint,
  paintCoordinates,
  paintScene,
  type View,
  viewAround,
} from "../src/shared/scene.ts";
import { type Sheet, TILE } from "../src/shared/sheets.ts";

const cellOf = (width: number, height: number) => ({ width, height });
const SHEETS = new Map<string, Sheet>([
  ["ground", { columns: 5, rows: 2, cell: cellOf(24, 24) }],
  ["avatar", { columns: 3, rows: 4, cell: cellOf(24, 24) }],
  ["tall", { columns: 3, rows: 4, cell: cellOf(30, 40) }],
  ["items", { columns: 19, rows: 15, cell: cellOf(12, 12), clipCell: 24 }],
  ["pots", { columns: 1, rows: 4, cell: cellOf(24, 24), clipCell: 32 }],
  ["glyphs", { columns: 19, rows: 10, cell: cellOf(9, 10) }],
  ["digits", { columns: 10, rows: 1, cell: cellOf(6, 7) }],
]);

const LEVEL = {
  w: 40,
  h: 30,
  tileset: "ground",
  level: Array.from({ length: 30 }, () => Array<number>(40).fill(7)),
};
const SIZE = { width: 240, height: 168 };
const VIEW: View = { left: 240, top: 240, ...SIZE };

const person = (
  x: number,
  y: number,
  rest: Partial<EntityRecord> = {},
): EntityRecord => ({
  eid: "someone",
  type: "homely",
  proto: "avatar",
  x,
  y,
  width: 1,
  height: 1,
  ...rest,
});

const show = (
  entities: EntityRecord[],
  { view = VIEW, time = 0, level = LEVEL } = {},
): Paint[] => paintScene({ level, entities, view, time, sheets: SHEETS });

/** What is painted from sheets that are not the ground. */
const copies = (paints: Paint[]) =>
  paints.flatMap((paint) =>
    paint.kind === "copy" && paint.sheet !== "ground" ? [paint] : [],
  );
/** The one picture of a lone entity. */
function pictureOf(entity: EntityRecord, options = {}) {
  const found = copies(show([entity], options));
  assert.strictEqual(found.length, 1);
  return found[0]!;
}

describe("viewAround", () => {
  it("has its subject in the middle", () => {
    assert.deepStrictEqual(viewAround({ x: 20, y: 15 }, SIZE, LEVEL), {
      left: 20 * TILE - 120,
      top: 15 * TILE - 84,
      ...SIZE,
    });
  });

  it("stops at the edges of the level", () => {
    const first = viewAround({ x: 0, y: 0 }, SIZE, LEVEL);
    assert.deepStrictEqual([first.left, first.top], [0, 0]);
    const last = viewAround({ x: 40, y: 30 }, SIZE, LEVEL);
    assert.deepStrictEqual(
      [last.left, last.top],
      [40 * TILE - SIZE.width, 30 * TILE - SIZE.height],
    );
  });

  it("has a level that is smaller than itself in the middle", () => {
    const view = viewAround(
      { x: 0, y: 0 },
      { width: 301, height: 200 },
      { w: 10, h: 5 },
    );
    assert.deepStrictEqual([view.left, view.top], [-31, -40]);
  });

  it("keeps whoever it follows on one spot, however they walk", () => {
    const speed = 0.0075;
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [Math.SQRT1_2, Math.SQRT1_2],
      [-Math.SQRT1_2, Math.SQRT1_2],
    ] as const) {
      for (const [width, height] of [
        [240, 168],
        [241, 167],
      ] as const) {
        const spots = new Set<string>();
        for (let ms = 0; ms < 600; ms += 7) {
          const x = 20.013 + dx * speed * ms;
          const y = 14.987 + dy * speed * ms;
          const view = viewAround({ x, y }, { width, height }, LEVEL);
          const picture = pictureOf(person(x, y), { view });
          spots.add(`${picture.x}, ${picture.y}`);
        }
        assert.strictEqual(spots.size, 1, [...spots].join("; "));
      }
    }
  });
});

describe("the ground", () => {
  it("covers the view exactly once, and nothing far outside of it", () => {
    const view = { left: 245, top: 251, width: 100, height: 50 };
    const covered = new Uint8Array(view.width * view.height);
    for (const paint of show([], { view })) {
      if (paint.kind !== "copy") continue;
      assert.ok(paint.x > -TILE && paint.x < view.width);
      assert.ok(paint.y > -TILE && paint.y < view.height);
      assert.strictEqual((paint.x + view.left) % TILE, 0);
      // Picture 7 of a sheet that is five wide.
      assert.deepStrictEqual([paint.fromX, paint.fromY], [48, 24]);
      for (let y = Math.max(paint.y, 0); y < paint.y + TILE; y++) {
        for (let x = Math.max(paint.x, 0); x < paint.x + TILE; x++) {
          if (x < view.width && y < view.height) covered[y * view.width + x]!++;
        }
      }
    }
    assert.ok(covered.every((times) => times === 1));
  });

  it("starts with a fill, for what is around the level", () => {
    const [first] = show([]);
    assert.ok(first?.kind === "fill" && first.color.a === 255);
    assert.deepStrictEqual(
      [first.x, first.y, first.width, first.height],
      [0, 0, SIZE.width, SIZE.height],
    );
  });

  it("leaves out tiles that the sheet does not have", () => {
    const level = { ...LEVEL, w: 2, h: 1, level: [[10, 9]] };
    const view = { left: 0, top: 0, width: 48, height: 24 };
    const tiles = show([], { level, view }).filter((it) => it.kind === "copy");
    assert.strictEqual(tiles.length, 1);
    assert.strictEqual(tiles[0]!.x, 24);
  });
});

describe("an entity", () => {
  it("is drawn in whole pixels, whatever it does", () => {
    const entities = Array.from({ length: 60 }, (_, i) =>
      person(10 + i * 0.1237, 11 + i * 0.0731, {
        nametag: "Somebody",
        image: i % 2 ? "avatar" : "tall",
        width: 1 - i * 0.01,
        movement: (["shake", "itemHover", "sheepBounce"] as const)[i % 3]!,
      }),
    );
    for (let time = 0; time < 2000; time += 137) {
      for (const paint of show(entities, { time })) {
        const { x, y, width, height } = paint;
        assert.ok([x, y, width, height].every(Number.isInteger));
      }
    }
  });

  it("stands with its bottom left corner where it is", () => {
    // 12.28 * 24 is 294.72, and 13.77 * 24 is 330.48.
    const { x, y } = pictureOf(person(12.28, 13.77));
    assert.deepStrictEqual([x, y], [295 - 240, 330 - 24 - 240]);
  });

  it("is as large as its picture, which stands on its feet in the middle", () => {
    const picture = pictureOf(person(12, 14, { image: "tall" }));
    assert.deepStrictEqual([picture.width, picture.height], [30, 40]);
    assert.strictEqual(picture.x, 12 * TILE - 240 - 3);
    assert.strictEqual(picture.y + picture.height, 14 * TILE - 240);
  });

  it("looks where it is heading, and sideways if that is both", () => {
    const rowFor = (direction?: Heading) =>
      pictureOf(person(12, 14, direction && { direction })).fromY / TILE;
    assert.strictEqual(rowFor(), 0);
    assert.strictEqual(rowFor([0, 1]), 0);
    assert.strictEqual(rowFor([-1, 0]), 1);
    assert.strictEqual(rowFor([1, 0]), 2);
    assert.strictEqual(rowFor([0, -1]), 3);
    assert.strictEqual(rowFor([-1, -1]), 1);
    assert.strictEqual(rowFor([1, 1]), 2);
  });

  it("takes steps, but only when it walks", () => {
    const poses = (velocity: Heading) =>
      [0, 179, 180, 360].map(
        (time) =>
          pictureOf(person(12, 14, { velocity }), { time }).fromX / TILE,
      );
    assert.deepStrictEqual(poses([0, 0]), [1, 1, 1, 1]);
    assert.deepStrictEqual(poses([0, 1]), [2, 2, 0, 2]);
  });

  it("is the part of the sheet that its clip says", () => {
    const item = pictureOf({
      ...person(12, 14),
      proto: "item",
      width: 0.45,
      height: 0.45,
      clip: { x: 5 * 24, y: 2 * 24, width: 22.5, height: 22.5 },
      movement: null,
    });
    assert.deepStrictEqual(item, {
      kind: "copy",
      sheet: "items",
      fromX: 60,
      fromY: 24,
      width: 12,
      height: 12,
      x: 12 * TILE - 240 - 1,
      y: 14 * TILE - 240 - 12,
    });

    const { proto: _, ...pot } = person(12, 14, { image: "pots" });
    const clip = { x: 0, y: 64, width: 32, height: 32 };
    assert.strictEqual(pictureOf({ ...pot, clip }).fromY, 48);
  });

  it("hovers if it is an item, unless it says otherwise", () => {
    const heights = (movement?: null) =>
      [0, 250, 750].map(
        (time) =>
          pictureOf(
            {
              ...person(12, 14, movement === null ? { movement } : {}),
              proto: "item",
            },
            { time },
          ).y,
      );
    const ground = 14 * TILE - 240 - 12;
    assert.deepStrictEqual(heights(), [ground - 2, ground - 5, ground]);
    assert.deepStrictEqual(heights(null), [ground, ground, ground]);
  });

  it("is left out if there is no such sheet", () => {
    const stranger = person(12, 14, { image: "stranger", nametag: "Who" });
    assert.deepStrictEqual(copies(show([stranger])), []);
  });

  it("is in front of whoever is further up", () => {
    const entities = [
      person(12, 14.2),
      person(13, 12.1),
      person(14, 14.3),
      person(15, 12.2),
    ];
    const order = (from: EntityRecord[]) =>
      copies(show(from)).map((it) => it.x);
    const expected = [13, 15, 12, 14].map((x) => x * TILE - 240);
    assert.deepStrictEqual(order(entities), expected);
    assert.deepStrictEqual(order(entities.toReversed()), expected);
    assert.strictEqual(entities[0]!.y, 14.2, "the input has been sorted");
  });

  it("shows until all of it has left the view", () => {
    const left = VIEW.left / TILE;
    const top = VIEW.top / TILE;
    const right = left + VIEW.width / TILE;
    const bottom = top + VIEW.height / TILE;
    const pixel = 1 / TILE;
    const isSeen = (x: number, y: number) =>
      copies(show([person(x, y)])).length === 1;

    assert.ok(isSeen(left - 1 + pixel, 12), "one column, on the left");
    assert.ok(!isSeen(left - 1, 12), "gone to the left");
    assert.ok(isSeen(right - pixel, 12), "one column, on the right");
    assert.ok(!isSeen(right, 12), "gone to the right");
    assert.ok(isSeen(12, top + pixel), "one row, at the top");
    assert.ok(!isSeen(12, top), "gone over the top");
    assert.ok(isSeen(12, bottom + 1 - pixel), "one row, at the bottom");
    assert.ok(!isSeen(12, bottom + 1), "gone below the bottom");
  });
});

describe("a name", () => {
  const named = (nametag: string, x = 14) => show([person(x, 14, { nametag })]);

  it("is above the middle of the picture, on a shade", () => {
    const shade = named("Alfred").findLast((paint) => paint.kind === "fill")!;
    const width = textWidth("Alfred");
    assert.strictEqual(shade.width, width + 10);
    const middle = 14 * TILE - 240 + 12;
    assert.strictEqual(shade.x, middle - Math.floor(width / 2) - 5);
    assert.ok(shade.y + shade.height < 13 * TILE - 240);
  });

  it("has a black letter behind every white one, and no spaces", () => {
    const glyphs = copies(named("Al B")).filter((it) => it.sheet === "glyphs");
    assert.strictEqual(glyphs.length, 6);
    const [black, white] = [glyphs.slice(0, 3), glyphs.slice(3)];
    for (const [i, letter] of white.entries()) {
      assert.strictEqual(black[i]!.x, letter.x + 1);
      assert.strictEqual(black[i]!.y, letter.y + 1);
      assert.strictEqual(black[i]!.fromX, letter.fromX);
      assert.strictEqual(black[i]!.fromY, letter.fromY + 50);
    }
  });

  it("has a question mark for what there is no letter for", () => {
    assert.deepStrictEqual(named("é☃"), named("??"));
  });

  it("is there while the one who has it is out of view", () => {
    const below = person(14, (VIEW.top + VIEW.height) / TILE + 1, {
      nametag: "Low",
    });
    const sheets = new Set(copies(show([below])).map((it) => it.sheet));
    assert.deepStrictEqual(sheets, new Set(["glyphs"]));
  });
});

describe("paintCoordinates", () => {
  const numbersAt = (view: View, level = LEVEL) => {
    const digits = copies(paintCoordinates(level, view, SHEETS));
    /** Joins the digits that are next to each other on a line. */
    const read = (key: "x" | "y") => {
      const numbers = new Map<number, string>();
      for (const digit of digits) {
        // The numbers of the columns are on the first line of all.
        const isColumn = digit.y === digits[0]!.y;
        if (isColumn !== (key === "x")) continue;
        const at =
          Math.floor((digit[key] + (key === "x" ? view.left : view.top)) / 24) *
          24;
        numbers.set(at, (numbers.get(at) ?? "") + digit.fromX / 6);
      }
      return numbers;
    };
    return { columns: read("x"), rows: read("y") };
  };

  it("numbers columns and rows by the tiles they are", () => {
    const { columns, rows } = numbersAt(VIEW);
    assert.strictEqual(columns.size, 10);
    for (const [at, number] of columns) {
      assert.strictEqual(number, String(at / TILE));
    }
    // The first row has the numbers of the columns in it.
    assert.strictEqual(rows.size, 6);
    for (const [at, number] of rows) {
      assert.strictEqual(number, String(at / TILE));
    }
  });

  it("stays on the level", () => {
    const view = { left: -50, top: -30, width: 400, height: 300 };
    const level = { ...LEVEL, w: 4, h: 3 };
    for (const paint of paintCoordinates(level, view, SHEETS)) {
      assert.ok(paint.x >= 50 && paint.x + paint.width <= 50 + 4 * TILE);
      assert.ok(paint.y >= 30 && paint.y + paint.height <= 30 + 3 * TILE);
    }
  });
});
