import { describe, it } from "node:test";
import * as assert from "assert";

import type { PathingContext } from "../src/entities/components/pathing/pathing.ts";
import { VectorFieldPathing } from "../src/entities/components/pathing/vectorFieldPathing.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import type { EntityHost, Point, Step } from "../src/entities/types.ts";
import { MT } from "../src/rng.ts";
import { Hitmap } from "../src/terrain.ts";

/**
 * Builds a hitmap from a drawing: `#` is solid, anything else is open.
 *
 * Any other character names a spot, returned as the *position* of an entity
 * standing on that tile. Positions are bottom-left corners, so something
 * covering row 4 has y = 5. The outermost ring of tiles is always off limits
 * (`Hitmap.fits` enforces it), so drawings leave it blank.
 */
function draw(...rows: readonly string[]) {
  const hitmap = new Hitmap(rows[0]!.length, rows.length);
  const spots: Record<string, Point> = {};
  rows.forEach((row, y) => {
    assert.strictEqual(row.length, rows[0]!.length, "ragged map");
    [...row].forEach((tile, x) => {
      if (tile === "#") {
        hitmap.set(x, y);
      } else if (tile !== "." && tile !== " ") {
        spots[tile] = { x, y: y + 1 };
      }
    });
  });
  const spot = (name: string): Point => {
    const found = spots[name];
    assert.ok(found, `no ${name} on the map`);
    return found;
  };
  return { hitmap, spot };
}

const standing = (hitmap: Hitmap, at: Point, seed = 42): PathingContext => ({
  at,
  width: 1,
  height: 1,
  hitmap,
  rng: new MT(seed),
});

const after = (at: Point, step: Step | null): Point => {
  assert.ok(step, "expected a step, got null");
  return { x: at.x + step[0], y: at.y + step[1] };
};

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const OPEN = new Hitmap(100, 100);
const MIDDLE: Point = { x: 50, y: 50 };

const COMPASS: ReadonlyArray<Step> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

const CELL = draw(
  "       ",
  " ##### ",
  " ##### ",
  " ##A## ",
  " ##### ",
  " ##### ",
  "       ",
);

describe("VectorFieldPathing", () => {
  const pathing = new VectorFieldPathing();

  describe("on open ground", () => {
    it("steps toward a target in each of the eight directions", () => {
      for (const [dx, dy] of COMPASS) {
        const target = { x: 50 + dx * 5, y: 50 + dy * 5 };
        assert.deepStrictEqual(pathing.toward(standing(OPEN, MIDDLE), target), [
          dx,
          dy,
        ]);
      }
    });

    it("stays put when it is already there", () => {
      assert.strictEqual(pathing.toward(standing(OPEN, MIDDLE), MIDDLE), null);
    });

    it("steps directly away from a single threat", () => {
      for (const [dx, dy] of COMPASS) {
        const threat = { x: 50 + dx * 5, y: 50 + dy * 5 };
        const step = pathing.away(standing(OPEN, MIDDLE), [threat]);
        assert.deepStrictEqual(after(MIDDLE, step), { x: 50 - dx, y: 50 - dy });
      }
    });

    it("sums every threat, not just the nearest", () => {
      // Fleeing only the nearer one, to the west, would mean due east.
      const west = { x: 47, y: 50 };
      const north = { x: 50, y: 44 };
      const both = pathing.away(standing(OPEN, MIDDLE), [west, north]);
      assert.deepStrictEqual(both, [1, 1]);
      assert.deepStrictEqual(
        pathing.away(standing(OPEN, MIDDLE), [west]),
        [1, 0],
      );
    });

    it("never steps at either of two threats that cancel out", () => {
      const threats = [
        { x: 47, y: 50 },
        { x: 53, y: 50 },
      ];
      for (let seed = 1; seed <= 50; seed++) {
        const step = pathing.away(standing(OPEN, MIDDLE, seed), threats);
        assert.ok(step);
        assert.notStrictEqual(step[1], 0, `seed ${seed} ran at a threat`);
      }
    });

    it("wanders reproducibly from the seed it is given", () => {
      const drift = (seed: number) => {
        const self = standing(OPEN, MIDDLE, seed);
        return Array.from({ length: 20 }, () => pathing.wander(self));
      };
      assert.deepStrictEqual(drift(7), drift(7));
      assert.notDeepStrictEqual(drift(7), drift(8));
      assert.ok(new Set(drift(7).map(String)).size > 1, "always the same way");
    });
  });

  describe("around walls", () => {
    const { hitmap, spot } = draw(
      "       ",
      " ..#.. ",
      " ..#.. ",
      " .A#.B ",
      " ..#.. ",
      " ..#.. ",
      "       ",
    );

    it("takes some other open step when the direct one is blocked", () => {
      for (let seed = 1; seed <= 50; seed++) {
        const self = standing(hitmap, spot("A"), seed);
        const step = pathing.toward(self, spot("B"));
        assert.ok(step);
        assert.ok(step[0] <= 0, `seed ${seed} walked into the wall`);
        assert.ok(pathing.stepIsOpen(self, step));
      }
    });

    it("only wanders onto open tiles", () => {
      for (let seed = 1; seed <= 50; seed++) {
        const step = pathing.wander(standing(hitmap, spot("A"), seed));
        assert.ok(step);
        assert.ok(step[0] <= 0, `seed ${seed} walked into the wall`);
      }
    });

    it("slides along a wall rather than into a threat", () => {
      const threat = { x: spot("A").x - 1, y: spot("A").y };
      for (let seed = 1; seed <= 50; seed++) {
        const step = pathing.away(standing(hitmap, spot("A"), seed), [threat]);
        assert.ok(step);
        assert.notDeepStrictEqual(step, [-1, 0]);
        assert.ok(step[0] <= 0, `seed ${seed} walked into the wall`);
      }
    });

    it("bolts past a threat when that is the only way out", () => {
      const dead = draw("      ", " #### ", " #A.T ", " #### ", "      ");
      assert.deepStrictEqual(
        pathing.away(standing(dead.hitmap, dead.spot("A")), [dead.spot("T")]),
        [1, 0],
      );
    });

    it("reports which steps are open", () => {
      const self = standing(hitmap, spot("A"));
      assert.strictEqual(pathing.stepIsOpen(self, [1, 0]), false);
      assert.strictEqual(pathing.stepIsOpen(self, [-1, 0]), true);
      assert.strictEqual(pathing.stepIsOpen(self, [0, 1]), true);
    });

    it("treats the edge of the region as a wall", () => {
      const corner = standing(OPEN, { x: 1, y: 2 });
      assert.strictEqual(pathing.stepIsOpen(corner, [-1, 0]), false);
      assert.strictEqual(pathing.stepIsOpen(corner, [0, -1]), false);
      assert.strictEqual(pathing.stepIsOpen(corner, [1, 1]), true);
    });
  });

  it("returns null when boxed in", () => {
    const self = standing(CELL.hitmap, CELL.spot("A"));
    assert.strictEqual(pathing.toward(self, { x: 1, y: 2 }), null);
    assert.strictEqual(pathing.away(self, [{ x: 1, y: 2 }]), null);
    assert.strictEqual(pathing.wander(self), null);
  });

  it("offers every neighbour from a fractional position", () => {
    // Walking a float from y - 1 to y + 1 by increments, as the original did,
    // can miss the last row or stage the entity's own tile.
    const at = { x: 50.1, y: 49.7 };
    const seen = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      seen.add(String(pathing.wander(standing(OPEN, at, seed))));
    }
    assert.deepStrictEqual([...seen].sort(), COMPASS.map(String).sort());
  });
});

describe("Sentient.pathingContext", () => {
  it("supplies the hitmap of whichever region the entity is in", () => {
    const hostWith = (hitmap: Hitmap): EntityHost => ({
      id: "overworld,field:0:0",
      width: hitmap.width,
      height: hitmap.height,
      hitmap,
      broadcast: () => {},
      add: () => {},
      remove: () => {},
      spawn: () => "e0",
      view: () => ({ entitiesWithin: () => [], find: () => null }),
    });
    const sheep = new Sheep(hostWith(CELL.hitmap));
    ({ x: sheep.x, y: sheep.y } = CELL.spot("A"));
    assert.strictEqual(sheep.pathing.wander(sheep.pathingContext), null);

    sheep.host = hostWith(OPEN);
    assert.ok(sheep.pathing.wander(sheep.pathingContext));
    assert.strictEqual(sheep.pathingContext.rng, sheep.rng);
  });
});
