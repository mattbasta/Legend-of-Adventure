import { describe, it } from "node:test";
import * as assert from "assert";

import { WalkingMovement } from "../src/entities/components/movement.ts";
import { AStarPathing } from "../src/entities/components/pathing/aStarPathing.ts";
import type {
  Pathing,
  PathingContext,
} from "../src/entities/components/pathing/pathing.ts";
import { VectorFieldPathing } from "../src/entities/components/pathing/vectorFieldPathing.ts";
import { Bully } from "../src/entities/species/bully.ts";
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

/** A hitmap that counts how often it is consulted. */
class CountingHitmap extends Hitmap {
  lookups = 0;
  override fits(x: number, y: number, w: number, h: number) {
    this.lookups++;
    return super.fits(x, y, w, h);
  }
}

/**
 * Walks from `from` by asking for a step every 100ms tick, the way
 * SentientBehavior does, and returns every position passed through. Fails if
 * the walker is ever more than halfway into something solid.
 */
function walk(
  hitmap: Hitmap,
  from: Point,
  ticks: number,
  decide: (self: PathingContext) => Step | null,
  speed = 0.004,
): readonly Point[] {
  const movement = new WalkingMovement(speed);
  const trail: Point[] = [from];
  const rng = new MT(42);
  let at = from;
  for (let tick = 0; tick <= ticks; tick++) {
    at = movement.integrate(tick * 100, at, hitmap);
    trail.push(at);
    assert.ok(
      hitmap.fits(Math.round(at.x), Math.round(at.y), 1, 1),
      `walked into a wall at ${at.x},${at.y}`,
    );
    const step = decide({ at, width: 1, height: 1, hitmap, rng });
    if (step) {
      movement.start(step[0], step[1]);
    } else {
      movement.stop();
    }
  }
  return trail;
}

const chase = (pathing: Pathing, target: Point) => (self: PathingContext) =>
  distance(self.at, target) <= 1 ? null : pathing.toward(self, target);

const CORRIDOR = draw(
  "              ",
  " ############ ",
  " #A........B# ",
  " ############ ",
  "              ",
);

const CORNER = draw(
  "            ",
  " ########## ",
  " #A.......# ",
  " ########.# ",
  " ########.# ",
  " ########.# ",
  " #B.......# ",
  " ########## ",
  "            ",
);

const VAULT = draw(
  "            ",
  " .......... ",
  " .......... ",
  " .A...####. ",
  " .....#.B#. ",
  " .....####. ",
  " .......... ",
  "            ",
);

/** The way round is longer than the hole that `openShortcut` makes. */
const wall = () => {
  const map = draw(
    "           ",
    " ....#.... ",
    " ....#.... ",
    " .A..#..B. ",
    " ....#.... ",
    " ......... ",
    "           ",
  );
  const openShortcut = () => map.hitmap.unset(5, 3);
  return { ...map, openShortcut };
};

describe("AStarPathing", () => {
  describe("toward", () => {
    it("walks the length of a corridor", () => {
      const { hitmap, spot } = CORRIDOR;
      const trail = walk(
        hitmap,
        spot("A"),
        40,
        chase(new AStarPathing(), spot("B")),
      );
      assert.ok(distance(trail.at(-1)!, spot("B")) <= 1);
    });

    it("walks around a corner, at any speed a species has", () => {
      const { hitmap, spot } = CORNER;
      // Same column at both ends: the way there starts by walking off in a
      // direction that gets no closer.
      assert.deepStrictEqual(
        new AStarPathing().toward(standing(hitmap, spot("A")), spot("B")),
        [1, 0],
      );
      for (const speed of [0.00075, 0.003, 0.0035, 0.004, 0.005]) {
        const trail = walk(
          hitmap,
          spot("A"),
          Math.ceil(24 / (speed * 100)),
          chase(new AStarPathing(), spot("B")),
          speed,
        );
        assert.ok(
          distance(trail.at(-1)!, spot("B")) <= 1,
          `stuck at speed ${speed}`,
        );
      }
    });

    it("sets off from anywhere within a tile", () => {
      for (let i = 0; i < 100; i++) {
        const at = { x: 50 + (i % 10) / 10, y: 50 + Math.floor(i / 10) / 10 };
        for (const [dx, dy] of COMPASS) {
          const target = { x: 50 + dx * 8, y: 50 + dy * 8 };
          const step = new AStarPathing().toward(standing(OPEN, at), target);
          assert.ok(
            distance(after(at, step), target) < distance(at, target),
            `from ${at.x},${at.y} to ${target.x},${target.y}`,
          );
        }
      }
    });

    it("gets around a wall that stops the vector field", () => {
      const { hitmap, spot } = draw(
        "             ",
        " ........... ",
        " ....####... ",
        " .......#... ",
        " .A.....#.B. ",
        " .......#... ",
        " ....####... ",
        " ........... ",
        "             ",
      );
      const closest = (pathing: Pathing) =>
        distance(
          walk(hitmap, spot("A"), 60, chase(pathing, spot("B"))).at(-1)!,
          spot("B"),
        );
      assert.ok(closest(new AStarPathing()) <= 1);
      assert.ok(closest(new VectorFieldPathing()) > 1);
    });

    it("does not cut corners", () => {
      const { hitmap, spot } = draw(
        "      ",
        " .... ",
        " .A#. ",
        " .#B. ",
        " .... ",
        "      ",
      );
      // The gap between the two blocks is open to the vector field.
      const self = standing(hitmap, spot("A"));
      assert.deepStrictEqual(
        new VectorFieldPathing().toward(self, spot("B")),
        [1, 1],
      );
      const step = new AStarPathing().toward(self, spot("B"));
      assert.ok(step);
      assert.notDeepStrictEqual(step, [1, 1]);
    });

    it("returns null for a goal it cannot reach", () => {
      const { hitmap, spot } = VAULT;
      const self = standing(hitmap, spot("A"));
      assert.strictEqual(new AStarPathing().toward(self, spot("B")), null);
      // Inside the wall itself, rather than behind it.
      assert.strictEqual(new AStarPathing().toward(self, { x: 6, y: 4 }), null);
    });

    it("returns null when boxed in", () => {
      const self = standing(CELL.hitmap, CELL.spot("A"));
      const pathing = new AStarPathing();
      assert.strictEqual(pathing.toward(self, { x: 5, y: 6 }), null);
      assert.strictEqual(pathing.toward(self, { x: 4, y: 4 }), null);
      assert.strictEqual(pathing.away(self, [{ x: 5, y: 6 }]), null);
      assert.strictEqual(pathing.wander(self), null);
    });

    it("gives up on a sealed goal in a big region, and stays given up", () => {
      const hitmap = new CountingHitmap(100, 100);
      const goal = { x: 60, y: 50 };
      for (const [dx, dy] of COMPASS) {
        hitmap.set(goal.x + dx, goal.y - 1 + dy);
      }
      const pathing = new AStarPathing();
      const self = standing(hitmap, MIDDLE);

      assert.strictEqual(pathing.toward(self, goal), null);
      // 1024 tiles, at most eight neighbours each, at most three checks per
      // neighbour. Searching the whole region would be nearly ten times this.
      assert.ok(hitmap.lookups <= 1024 * 24 + 16, `${hitmap.lookups} lookups`);

      hitmap.lookups = 0;
      assert.strictEqual(pathing.toward(self, goal), null);
      assert.strictEqual(hitmap.lookups, 0, "searched again for nothing");
    });
  });

  describe("the remembered route", () => {
    it("is reused across calls, and dropped by forget()", () => {
      const { hitmap, spot, openShortcut } = wall();
      const pathing = new AStarPathing();
      const self = standing(hitmap, spot("A"));

      // Around the bottom of the wall.
      const around = pathing.toward(self, spot("B"));
      assert.ok(around);
      assert.strictEqual(around[1], 1);

      // A better way opens up, but nothing makes it look again...
      openShortcut();
      assert.deepStrictEqual(pathing.toward(self, spot("B")), around);

      // ...until it is told to.
      pathing.forget();
      assert.deepStrictEqual(pathing.toward(self, spot("B")), [1, 0]);
    });

    it("costs nothing to follow", () => {
      const hitmap = new CountingHitmap(100, 100);
      const pathing = new AStarPathing();
      const target = { x: 65, y: 57 };
      pathing.toward(standing(hitmap, MIDDLE), target);
      assert.ok(hitmap.lookups > 0);

      hitmap.lookups = 0;
      pathing.toward(standing(hitmap, { x: 50.4, y: 50 }), target);
      assert.strictEqual(hitmap.lookups, 0);
    });

    it("is replaced when the target moves to another tile", () => {
      const pathing = new AStarPathing();
      const self = standing(OPEN, MIDDLE);
      assert.deepStrictEqual(pathing.toward(self, { x: 60, y: 50 }), [1, 0]);
      assert.deepStrictEqual(pathing.toward(self, { x: 40, y: 50 }), [-1, 0]);
    });

    it("is replaced when we are knocked off it", () => {
      const pathing = new AStarPathing();
      const target = { x: 60, y: 50 };
      pathing.toward(standing(OPEN, MIDDLE), target);
      const knocked = standing(OPEN, { x: 60, y: 40 });
      assert.deepStrictEqual(pathing.toward(knocked, target), [0, 1]);
    });

    it("decides how long a step stays good", () => {
      const { hitmap, spot } = CORNER;
      const pathing = new AStarPathing();
      const at = (x: number, y: number) => standing(hitmap, { x, y });
      const { x, y } = spot("A");
      pathing.toward(at(x, y), spot("B"));

      // A hair out of line with the corridor is still fine...
      assert.strictEqual(
        pathing.stepIsOpen(at(x + 0.4, y + 0.1), [1, 0]),
        true,
      );
      // ...the opposite way is not...
      assert.strictEqual(pathing.stepIsOpen(at(x + 0.4, y), [-1, 0]), false);
      // ...and at the corner it is time to turn.
      assert.strictEqual(pathing.stepIsOpen(at(x + 7, y), [1, 0]), false);
      assert.strictEqual(pathing.stepIsOpen(at(x + 7, y), [0, 1]), true);
    });

    it("does not outlive a decision to wander", () => {
      const pathing = new AStarPathing();
      const self = standing(OPEN, MIDDLE);
      pathing.toward(self, { x: 60, y: 50 });
      const drift = pathing.wander(self);
      assert.ok(drift);
      assert.strictEqual(pathing.stepIsOpen(self, drift), true);
      assert.strictEqual(pathing.stepIsOpen(self, [-1, 0]), true);
    });
  });

  describe("away", () => {
    it("puts distance between itself and a threat, whatever the seed", () => {
      const threat = { x: 48, y: 50 };
      for (let seed = 1; seed <= 100; seed++) {
        const pathing = new AStarPathing();
        const rng = new MT(seed);
        const trail = walk(OPEN, MIDDLE, 20, (self) =>
          pathing.away({ ...self, rng }, [threat]),
        );
        const gained = distance(trail.at(-1)!, threat) - 2;
        assert.ok(gained > 2, `seed ${seed} only gained ${gained}`);
      }
    });

    it("degrades to the nearest of several threats", () => {
      const nearest = { x: 48, y: 50 };
      const further = { x: 50, y: 44 };
      const alone = new AStarPathing().away(standing(OPEN, MIDDLE), [nearest]);
      const both = new AStarPathing().away(standing(OPEN, MIDDLE), [
        further,
        nearest,
      ]);
      assert.deepStrictEqual(both, alone);
    });

    it("remembers its escape until the threat moves or it is forgotten", () => {
      const hitmap = new CountingHitmap(100, 100);
      const pathing = new AStarPathing();
      const lookupsFor = (threat: Point) => {
        hitmap.lookups = 0;
        assert.ok(pathing.away(standing(hitmap, MIDDLE), [threat]));
        return hitmap.lookups;
      };
      assert.ok(lookupsFor({ x: 48, y: 50 }) > 0);
      assert.strictEqual(lookupsFor({ x: 48.5, y: 50 }), 0);
      assert.ok(lookupsFor({ x: 50, y: 52 }) > 0);
      assert.strictEqual(lookupsFor({ x: 50, y: 52 }), 0);
      pathing.forget();
      assert.ok(lookupsFor({ x: 50, y: 52 }) > 0);
    });
  });

  it("wanders exactly as the vector field does", () => {
    for (let seed = 1; seed <= 50; seed++) {
      assert.deepStrictEqual(
        new AStarPathing().wander(standing(OPEN, MIDDLE, seed)),
        new VectorFieldPathing().wander(standing(OPEN, MIDDLE, seed)),
      );
    }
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

    // People path differently, but are supplied the same way.
    const bully = new Bully(hostWith(CORNER.hitmap));
    ({ x: bully.x, y: bully.y } = CORNER.spot("A"));
    assert.ok(bully.pathing instanceof AStarPathing);
    assert.deepStrictEqual(
      bully.pathing.toward(bully.pathingContext, CORNER.spot("B")),
      [1, 0],
    );
  });
});
