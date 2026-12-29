import { describe, it } from "node:test";
import * as assert from "assert";

import type { Sentient } from "../src/entities/sentient.ts";
import { Homely } from "../src/entities/species/homely.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import { Trader } from "../src/entities/species/trader.ts";
import { Hitmap } from "../src/terrain.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

/**
 * The space behind a shop counter, three tiles by two, walled in. The way out
 * at the bottom right only touches it at the corner, so nobody can fit through.
 */
const POCKET = [
  "         ",
  " ####### ",
  " ##...## ",
  " ##...## ",
  " #####.. ",
  " ....... ",
  "         ",
];
/** Where a body one tile square can be. `y` is its bottom edge. */
const LEFT = 3;
const RIGHT = 5;
const TOP = 3;
const BOTTOM = 4;

/** Not lined up with the tiles, as people never are when a region is made. */
const SPAWN = { x: 3.37, y: 3.02 };

const KINDS: ReadonlyArray<
  [name: string, create: (region: FakeRegion) => Sentient]
> = [
  // From the slowest there is to one that crosses the pocket in half a second.
  ["homely", (region) => new Homely(region)],
  ["sheep", (region) => new Sheep(region)],
  ["trader", (region) => new Trader(region)],
];

function pocket(seed: number): FakeRegion {
  const width = POCKET[0]!.length;
  const height = POCKET.length;
  const region = new FakeRegion({ width, height, seed });
  region.hitmap = new Hitmap(width, height);
  POCKET.forEach((row, y) =>
    [...row].forEach((tile, x) => {
      if (tile === "#") {
        region.hitmap.set(x, y);
      }
    }),
  );
  return region;
}

/** For comparing positions, which come out of a lot of adding up. */
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

function assertInside({ x, y, host }: Sentient, when: string): void {
  const where = `${x},${y} ${when}`;
  assert.ok(host.hitmap.fits(x, y, 1, 1), `in a wall at ${where}`);
  // Fitting is not enough: there is open ground on the far side too.
  assert.ok(
    x > LEFT - 0.5 && x < RIGHT + 0.5 && y > TOP - 0.5 && y < BOTTOM + 0.5,
    `got out to ${where}`,
  );
}

describe("wandering in an enclosed space", () => {
  for (const [name, create] of KINDS) {
    it(`takes a ${name} into every corner, and never out`, () => {
      for (let seed = 1; seed <= 5; seed++) {
        const region = pocket(seed);
        const wanderer = region.place(create(region), SPAWN.x, SPAWN.y);
        const corners = new Set<string>();

        // Half an hour.
        for (let tick = 0; tick < 18_000; tick++) {
          region.tick();
          assertInside(wanderer, `with seed ${seed}`);
          for (const x of [LEFT, RIGHT]) {
            for (const y of [TOP, BOTTOM]) {
              if (near(wanderer.x, x) && near(wanderer.y, y)) {
                corners.add(`${x},${y}`);
              }
            }
          }
        }

        assert.deepStrictEqual(
          [...corners].sort(),
          ["3,3", "3,4", "5,3", "5,4"],
          `seed ${seed}`,
        );
      }
    });

    it(`keeps a ${name} in when a tick comes late`, () => {
      const region = pocket(1);
      const wanderer = region.place(create(region), SPAWN.x, SPAWN.y);
      for (let tick = 0; tick < 2_000; tick++) {
        region.now += 2_000;
        region.tick();
        assertInside(wanderer, "after a late tick");
      }
    });
  }

  it("does not carry someone into a wall when they are hit", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const region = pocket(seed);
      const trader = region.place(new Trader(region), SPAWN.x, SPAWN.y);
      region.addDummy({ eid: "p1", type: EntityType.player, x: 4, y: 5 });
      region.advance(1_000 + seed * 100);

      // They only choose which way to run at the end of the tick, having
      // spent it finishing the step they were on.
      region.strike("p1", trader);
      region.tick();
      assertInside(trader, `with seed ${seed}`);
    }
  });

  it("stays put where there is no room at all", () => {
    const region = pocket(1);
    for (const x of [LEFT, RIGHT]) {
      region.hitmap.set(x, TOP - 1);
      region.hitmap.set(x, BOTTOM - 1);
    }
    region.hitmap.set(4, TOP - 1);
    const homely = region.place(new Homely(region), 4, BOTTOM);
    region.advance(60_000);
    assert.deepStrictEqual([homely.x, homely.y], [4, BOTTOM]);
  });

  it("gets out of a wall that a chase left it brushing", () => {
    const region = pocket(1);
    // Just over halfway into the counter.
    const homely = region.place(new Homely(region), RIGHT + 0.55, BOTTOM);
    region.advance(120_000);
    assertInside(homely, "after two minutes");
  });
});
