import { after, before, beforeEach, describe, it } from "node:test";
import * as assert from "assert";

import { Zombie } from "../src/entities/species/zombie.ts";
import {
  type EntityHost,
  Faction,
  type RegionView,
} from "../src/entities/types.ts";
import { ItemEntity } from "../src/entities/itemEntity.ts";
import { ChestEntity, PotEntity, VirtualEntity } from "../src/entity.ts";
import { Region, RegionSnapshot } from "../src/regions.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import { EntityType } from "../src/types.ts";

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
      region.removeEntity(entity);
    }
    region.tick();
  });
  after(() => region.dispose());

  /** An old-tree placeholder, which stays exactly where it is put. */
  const place = (
    x: number,
    y: number,
    type: EntityType = EntityType.homely,
  ) => {
    const entity = new VirtualEntity(type, region);
    entity.setPosition(x, y);
    region.addEntity(entity);
    return entity;
  };

  it("sees the entities a region was generated with", () => {
    const populated = new Region(WorldType.Overworld, RegionType.Field, 0, 0);
    try {
      const everything = populated.view().entitiesWithin(0, 0, Infinity);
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

      assert.deepStrictEqual(eids(region.view().entitiesWithin(10, 10, 5)), [
        inside.eid,
        edge.eid,
      ]);
    });

    it("measures distance from the point asked about", () => {
      place(13, 14);
      const [ref] = region.view().entitiesWithin(10, 10, 20);
      assert.strictEqual(ref!.distance, 5);
      const [other] = region.view().entitiesWithin(13, 10, 20);
      assert.strictEqual(other!.distance, 4);
    });

    it("lists the nearest first, whatever order they arrived in", () => {
      const far = place(18, 10);
      const near = place(11, 10);
      const middle = place(14, 10);
      assert.deepStrictEqual(eids(region.view().entitiesWithin(10, 10, 20)), [
        near.eid,
        middle.eid,
        far.eid,
      ]);
    });

    it("reports props and items as well as creatures", () => {
      const sheep = region.getEntity(region.spawn(EntityType.sheep, 10, 10))!;
      const chest = new ChestEntity(region, 11, 10);
      const pot = new PotEntity(region, 12, 10);
      const item = new ItemEntity("f5", sheep);
      for (const entity of [chest, pot, item]) {
        region.addEntity(entity);
      }

      const types = region
        .view()
        .entitiesWithin(10, 10, 5)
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
    it("describes an entity as seen from the given point", () => {
      const target = place(13, 14, EntityType.child);
      assert.deepStrictEqual(region.view().find(target.eid, { x: 10, y: 10 }), {
        eid: target.eid,
        type: EntityType.child,
        faction: null,
        x: 13,
        y: 14,
        distance: 5,
      });
      assert.strictEqual(
        region.view().find(target.eid, { x: 13, y: 13 })!.distance,
        1,
      );
    });

    it("returns null for an eid that is not here", () => {
      place(10, 10);
      assert.strictEqual(region.view().find("nobody", { x: 0, y: 0 }), null);
    });
  });

  describe("faction", () => {
    it("is inferred from type for entities that predate factions", () => {
      const check = (type: EntityType, expected: Faction | null) => {
        const { eid } = place(10, 10, type);
        region.tick();
        const ref = region.view().find(eid, { x: 0, y: 0 });
        assert.strictEqual(ref!.faction, expected, type);
      };
      check(EntityType.zombie, Faction.undead);
      check(EntityType.deathWaker, Faction.undead);
      check(EntityType.wolf, null);
      check(EntityType.player, null);
    });
  });

  describe("consistency", () => {
    it("holds still for a whole tick while entities move, come and go", () => {
      const from = { x: 0, y: 0 };
      const mover = place(3, 4);
      const leaver = place(6, 8);
      let arrival: VirtualEntity | null = null;

      // Ticks first (Set order), so everything it does happens before the
      // observer's turn.
      mover.tick = () => {
        region.view();
        mover.setPosition(30, 40);
        region.removeEntity(leaver);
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
  it("accepts entities from the redesigned tree", () => {
    const host: EntityHost = {
      id: "overworld,field:0:0",
      width: 100,
      height: 100,
      broadcast() {},
      add() {},
      remove() {},
      spawn: () => "unused",
      view: () => new RegionSnapshot([]),
    };
    const zombie = new Zombie(host);
    zombie.x = 3;
    zombie.y = 4;

    assert.deepStrictEqual(
      new RegionSnapshot([zombie]).find(zombie.eid, { x: 0, y: 0 }),
      {
        eid: zombie.eid,
        type: EntityType.zombie,
        faction: Faction.undead,
        x: 3,
        y: 4,
        distance: 5,
      },
    );
  });

  it("takes a declared faction over the one inferred from type", () => {
    const turncoat = {
      eid: "z",
      type: EntityType.zombie,
      x: 0,
      y: 0,
      faction: null,
    };
    const ref = new RegionSnapshot([turncoat]).find("z", { x: 0, y: 0 });
    assert.strictEqual(ref!.faction, null);
  });
});
