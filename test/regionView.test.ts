import { after, before, beforeEach, describe, it } from "node:test";
import * as assert from "assert";

import { Entity } from "../src/entities/entity.ts";
import {
  type EntityHost,
  Faction,
  type RegionView,
} from "../src/entities/types.ts";
import { Item, ITEM_SIZE } from "../src/entities/item.ts";
import type { Body } from "../src/geometry.ts";
import { Region, RegionSnapshot, type Visible } from "../src/regions.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import { EntityType } from "../src/types.ts";

/** Somebody to do the looking. */
const at = (x: number, y: number): Body => ({ x, y, width: 1, height: 1 });

/** Passes for any type, and stays exactly where it is put. */
class Statue extends Entity {
  private readonly likeness: EntityType;

  constructor(host: EntityHost, likeness: EntityType) {
    super(host);
    this.likeness = likeness;
  }

  override get type(): EntityType {
    return this.likeness;
  }

  override describe() {
    return {};
  }
}

const eids = (refs: ReturnType<RegionView["entitiesWithin"]>) =>
  refs.map((ref) => ref.eid);

/**
 * These run against a real Region, emptied of its generated population so
 * each test controls exactly who is standing where. Its own interval is
 * stopped too: ticks happen only when a test calls `tick()`.
 */
describe("Region.view", () => {
  let region: Region;

  before(() => {
    region = new Region(WorldType.Overworld, RegionType.Field, 2, 1);
    clearInterval(region.ticker);
  });
  beforeEach(() => {
    for (const entity of [...region.entities]) {
      region.remove(entity);
    }
  });
  after(() => region.dispose());

  const place = (
    x: number,
    y: number,
    type: EntityType = EntityType.homely,
  ) => {
    const statue = new Statue(region, type);
    statue.x = x;
    statue.y = y;
    region.add(statue);
    return statue;
  };

  /** What everyone sees on their next turn. */
  const freshView = () => {
    region.tick();
    return region.view();
  };

  it("sees the entities a region was generated with", () => {
    const populated = new Region(WorldType.Overworld, RegionType.Field, 0, 0);
    try {
      populated.tick();
      const everything = populated.view().entitiesWithin(at(0, 0), Infinity);
      assert.ok(everything.length > 0);
      assert.deepStrictEqual(
        new Set(eids(everything)),
        new Set(populated.entityMap.keys()),
      );
    } finally {
      populated.dispose();
    }
  });

  describe("entitiesWithin", () => {
    it("returns only what is inside the radius, edge included", () => {
      const inside = place(12, 10);
      const edge = place(10, 15);
      place(15.01, 10);
      // Inside the bounding box but outside the circle.
      place(14, 14);

      assert.deepStrictEqual(eids(freshView().entitiesWithin(at(10, 10), 5)), [
        inside.eid,
        edge.eid,
      ]);
    });

    it("measures distance from the body asked about", () => {
      place(13, 14);
      const [ref] = freshView().entitiesWithin(at(10, 10), 20);
      assert.strictEqual(ref!.distance, 5);
      const [other] = freshView().entitiesWithin(at(13, 10), 20);
      assert.strictEqual(other!.distance, 4);
    });

    it("measures from middle to middle, whatever the sizes", () => {
      // Dead center on somebody at 10,10, whose middle is at 10.5,9.5.
      Item.drop(region, "f5", 10.5 - ITEM_SIZE / 2, 9.5 + ITEM_SIZE / 2);
      const [ref] = freshView().entitiesWithin(at(10, 10), 5);
      assert.ok(ref!.distance < 1e-9, `at ${ref!.distance}`);
    });

    it("lists the nearest first, whatever order they arrived in", () => {
      const far = place(18, 10);
      const near = place(11, 10);
      const middle = place(14, 10);
      assert.deepStrictEqual(eids(freshView().entitiesWithin(at(10, 10), 20)), [
        near.eid,
        middle.eid,
        far.eid,
      ]);
    });

    it("reports props and items as well as creatures", () => {
      for (const type of [EntityType.sheep, EntityType.chest, EntityType.pot]) {
        region.spawn(type, 10, 10);
      }
      Item.drop(region, "f5", 11, 10);

      const types = freshView()
        .entitiesWithin(at(10, 10), 5)
        .map((ref) => ref.type);
      assert.deepStrictEqual(types.toSorted(), [
        EntityType.chest,
        EntityType.item,
        EntityType.pot,
        EntityType.sheep,
      ]);
    });
  });

  describe("find", () => {
    it("describes an entity as seen from the given body", () => {
      const target = place(13, 14, EntityType.child);
      assert.deepStrictEqual(freshView().find(target.eid, at(10, 10)), {
        eid: target.eid,
        type: EntityType.child,
        faction: null,
        x: 13,
        y: 14,
        width: 1,
        height: 1,
        distance: 5,
      });
      assert.strictEqual(freshView().find(target.eid, at(13, 13))!.distance, 1);
    });

    it("returns null for an eid that is not here", () => {
      place(10, 10);
      assert.strictEqual(freshView().find("nobody", at(0, 0)), null);
    });
  });

  describe("consistency", () => {
    it("holds still for a whole tick while entities move, come and go", () => {
      const from = at(0, 0);
      const mover = place(3, 4);
      const leaver = place(6, 8);
      let arrival: Statue | null = null;

      // Ticks first (Set order), so everything it does happens before the
      // observer's turn.
      mover.tick = () => {
        region.view();
        mover.x = 30;
        mover.y = 40;
        region.remove(leaver);
        arrival ??= place(1, 1);
      };
      const observed: RegionView[] = [];
      const observer = place(0, 0);
      observer.tick = () => {
        observed.push(region.view());
      };

      region.tick();
      const [during] = observed;
      assert.strictEqual(during!.find(mover.eid, from)!.distance, 5);
      assert.strictEqual(during!.find(leaver.eid, from)!.distance, 10);
      assert.strictEqual(during!.find(arrival!.eid, from), null);

      mover.tick = () => {};
      region.tick();
      const next = observed[1]!;
      assert.strictEqual(next.find(mover.eid, from)!.distance, 50);
      assert.strictEqual(next.find(leaver.eid, from), null);
      assert.ok(next.find(arrival!.eid, from));
      // The old view still describes the tick it was taken in.
      assert.strictEqual(during!.find(mover.eid, from)!.distance, 5);
    });

    it("hands every caller in a tick the same view", () => {
      const views: RegionView[] = [];
      for (const x of [1, 2]) {
        place(x, 1).tick = () => {
          views.push(region.view());
        };
      }
      region.tick();
      assert.strictEqual(views.length, 2);
      assert.strictEqual(views[0], views[1]);

      region.tick();
      assert.notStrictEqual(views[2], views[0]);
    });
  });
});

describe("RegionSnapshot", () => {
  it("reports the faction an entity declares", () => {
    // Getters on the prototype, as `type` and `faction` are on an Entity.
    class Shambler {
      readonly eid = "z";
      readonly x = 3;
      readonly y = 4;
      readonly width = 1;
      readonly height = 1;
      get type() {
        return EntityType.zombie;
      }
      get faction() {
        return Faction.undead;
      }
    }
    const zombie: Visible = new Shambler();

    assert.deepStrictEqual(new RegionSnapshot([zombie]).find("z", at(0, 0)), {
      eid: "z",
      type: EntityType.zombie,
      faction: Faction.undead,
      x: 3,
      y: 4,
      width: 1,
      height: 1,
      distance: 5,
    });
  });
});
