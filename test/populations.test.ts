import { after, describe, it } from "node:test";
import * as assert from "assert";

import type { Entity } from "../src/entities/entity.ts";
import { disposeAllRegions, Region } from "../src/regions.ts";
import { Terrain } from "../src/terrain.ts";
import { INTERIORS } from "../src/terrainGen/buildings/interiors.ts";
import type { AddedEntity } from "../src/terrainGen/canvas.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import { getLevelPlan } from "../src/terrainGen/dungeons/levelPlan.ts";
import { isDungeonEntrance } from "../src/terrainGen/fields/dungeonEntrance.ts";
import { isTown } from "../src/terrainGen/fields/towns.ts";
import type { RegionAddress } from "../src/terrainGen/regionKind.ts";
import { EntityType } from "../src/types.ts";

const PROPS: EntityType[] = [EntityType.chest, EntityType.pot];

const field = (x: number, y: number): RegionAddress => ({
  type: RegionType.Field,
  parentID: WorldType.Overworld,
  x,
  y,
  instance: null,
});

const FIELDS = Array.from({ length: 400 }, (_, i) =>
  field((i % 20) - 10, Math.floor(i / 20) - 10),
);
const TOWNS = FIELDS.filter(({ x, y }) => isTown(x, y));
const PLAIN = FIELDS.filter(({ x, y }) => !isTown(x, y));

const building = (
  type: RegionType,
  town: number,
  instance: number,
): RegionAddress => ({
  type,
  parentID: `overworld,field:${town}:0`,
  x: 0,
  y: 0,
  instance,
});

const BUILDINGS = [RegionType.House, RegionType.Shop].flatMap((type) =>
  Array.from({ length: 120 }, (_, i) =>
    building(type, Math.floor(i / 10), i % 10),
  ),
);

/** Every place of the first levels of a few dungeons. */
const DUNGEON_ROOMS = FIELDS.filter(({ x, y }) => isDungeonEntrance(x, y))
  .slice(0, 12)
  .flatMap(({ x, y }) => {
    const parentID = `overworld,field:${x}:${y}`;
    const plan = getLevelPlan(parentID);
    return Array.from(
      { length: plan.width * plan.height },
      (_, i): RegionAddress => ({
        type: RegionType.Dungeon,
        parentID,
        x: plan.left + (i % plan.width),
        y: plan.top + Math.floor(i / plan.width),
        instance: null,
      }),
    );
  });

const typesOf = (entities: AddedEntity[]) => entities.map(({ type }) => type);

describe("who is on a field", () => {
  it("is one to five animals, the first and the fifth of them wolves", () => {
    const sizes = new Set<number>();
    for (const address of PLAIN) {
      const types = typesOf(new Terrain(address).entities);
      sizes.add(types.length);
      assert.deepStrictEqual(
        types,
        [
          EntityType.wolf,
          EntityType.sheep,
          EntityType.sheep,
          EntityType.sheep,
          EntityType.wolf,
        ].slice(0, types.length),
      );
    }
    assert.deepStrictEqual([...sizes].sort(), [1, 2, 3, 4, 5]);
  });

  it("is also a town's people, where there is a town", () => {
    const soldiers = new Set<number>();
    assert.ok(TOWNS.length > 30);
    for (const address of TOWNS) {
      const types = typesOf(new Terrain(address).entities);
      const people = types.slice(types.findLastIndex(isAnimal) + 1);
      const guard = people.lastIndexOf(EntityType.soldier) + 1;
      soldiers.add(guard);
      assert.deepStrictEqual(people, [
        ...Array<EntityType>(guard).fill(EntityType.soldier),
        EntityType.bully,
        EntityType.child,
        EntityType.child,
        EntityType.child,
        EntityType.trader,
      ]);
    }
    assert.deepStrictEqual([...soldiers].sort(), [1, 2]);
  });
});

const isAnimal = (type: EntityType) =>
  type === EntityType.wolf || type === EntityType.sheep;

describe("who is in a dungeon room", () => {
  it("is up to three of the undead, the first of them a death waker", () => {
    const sizes = new Set<number>();
    assert.ok(DUNGEON_ROOMS.length > 100);
    for (const address of DUNGEON_ROOMS) {
      const types = typesOf(new Terrain(address).entities);
      sizes.add(types.length);
      assert.deepStrictEqual(
        types,
        [EntityType.deathWaker, EntityType.zombie, EntityType.zombie].slice(
          0,
          types.length,
        ),
      );
    }
    assert.deepStrictEqual([...sizes].sort(), [0, 1, 2, 3]);
  });
});

describe("who and what is in a building", () => {
  it("is a family, and now and then a soldier and a trader", () => {
    const seen = new Set<string>();
    for (const address of BUILDINGS) {
      const { entities } = new Terrain(address);
      const people = typesOf(entities).filter((type) => !PROPS.includes(type));
      const family = address.type === RegionType.Shop ? 4 : 2;
      assert.deepStrictEqual(
        people.slice(0, family),
        Array(family).fill(EntityType.homely),
      );
      const others = people.slice(family);
      seen.add(others.join("+"));
      assert.ok(
        ["", "soldier", "trader", "soldier+trader"].includes(others.join("+")),
        others.join("+"),
      );
    }
    assert.strictEqual(seen.size, 4);
  });

  it("is a full chest on every chest that was drawn", () => {
    let chests = 0;
    const sizes = new Set<number>();
    for (const address of BUILDINGS) {
      const { entities, tiles, width } = new Terrain(address);
      const expected = [...tiles.keys()]
        .filter((i) => tiles[i] === INTERIORS.chest)
        .map((i) => ({ x: i % width, y: Math.floor(i / width) + 0.75 }));
      const found = entities.filter(({ type }) => type === EntityType.chest);
      assert.deepStrictEqual(
        found.map(({ x, y }) => ({ x, y })),
        expected,
      );
      for (const chest of found) {
        assert.ok(chest.type === EntityType.chest);
        sizes.add(chest.holds.length);
        for (const code of chest.holds) {
          assert.match(code, /^(wsw\.[a-z]+\.[1-9]|p\d|f[0-8])$/);
        }
      }
      chests += found.length;
    }
    assert.ok(chests > 200, `only ${chests} chests`);
    assert.deepStrictEqual([...sizes].sort(), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("is a pot on every pot that was drawn, and most hide something", () => {
    const hidden = { nothing: 0, item: 0, ambush: 0 };
    const variants = new Set<number>();
    for (const address of BUILDINGS) {
      const { entities, tiles, width } = new Terrain(address);
      const expected = [...tiles.keys()]
        .filter((i) => tiles[i] === INTERIORS.pot)
        .map((i) => ({ x: i % width, y: Math.floor(i / width) + 1.25 }));
      const found = entities.filter(({ type }) => type === EntityType.pot);
      assert.deepStrictEqual(
        found.map(({ x, y }) => ({ x, y })),
        expected,
      );
      for (const pot of found) {
        assert.ok(pot.type === EntityType.pot);
        variants.add(pot.variant);
        if (pot.hides === null) {
          hidden.nothing++;
        } else if ("ambush" in pot.hides) {
          assert.strictEqual(pot.hides.ambush, EntityType.soldier);
          hidden.ambush++;
        } else {
          assert.match(pot.hides.item, /^(wsw\.[a-z]+\.\d|p\d|f[0-8])$/);
          hidden.item++;
        }
      }
    }
    assert.deepStrictEqual([...variants].sort(), [0, 1, 2]);
    assert.ok(hidden.item > hidden.nothing, JSON.stringify(hidden));
    assert.ok(hidden.nothing > hidden.ambush, JSON.stringify(hidden));
    assert.ok(hidden.ambush > 0, JSON.stringify(hidden));
  });
});

describe("everyone a region starts with", () => {
  it("stands where there is room, a tile in from the edge", () => {
    const some = [
      ...PLAIN.slice(0, 40),
      ...TOWNS.slice(0, 20),
      ...DUNGEON_ROOMS.slice(0, 60),
      ...BUILDINGS.slice(0, 40),
      ...BUILDINGS.slice(-40),
    ];
    for (const address of some) {
      const { entities, hitmap } = new Terrain(address);
      for (const { type, x, y } of entities) {
        if (!PROPS.includes(type)) {
          assert.ok(hitmap.fits(x, y, 1, 1), `${type} at ${x}, ${y}`);
        }
      }
    }
  });

  it("is the same every time the region is drawn", () => {
    for (const address of [TOWNS[0]!, DUNGEON_ROOMS[0]!, BUILDINGS[0]!]) {
      assert.deepStrictEqual(
        new Terrain(address).entities,
        new Terrain(address).entities,
      );
    }
  });
});

describe("a region", () => {
  after(disposeAllRegions);

  /** What a chest or a pot keeps to itself. */
  interface Insides {
    contents: { slots: (string | null)[]; counts: number[] };
    variant: number;
    item: string | null;
    ambush: EntityType | null;
  }
  const insidesOf = (entity: Entity) => entity as unknown as Insides;

  it("brings to life everyone and everything it was drawn with", () => {
    const regions = [
      new Region(WorldType.Overworld, RegionType.Field, 0, 0),
      new Region("overworld,field:1:0", RegionType.Dungeon, 0, 0),
      new Region("overworld,field:0:0", RegionType.Shop, 0, 0, 0),
      new Region("overworld,field:0:0", RegionType.Shop, 0, 0, 3),
      new Region("overworld,field:0:0", RegionType.House, 0, 0, 2),
    ];
    let chests = 0;
    let pots = 0;
    for (const region of regions) {
      const drawn = region.terrain.entities;
      const alive = [...region.entities];
      assert.deepStrictEqual(
        alive.map(({ type, x, y }) => ({ type, x, y })),
        drawn.map(({ type, x, y }) => ({ type, x, y })),
        region.id,
      );

      drawn.forEach((entity, i) => {
        const insides = insidesOf(alive[i]!);
        if (entity.type === EntityType.chest) {
          chests++;
          const { slots, counts } = insides.contents;
          const held = slots.flatMap((code, slot) =>
            code === null ? [] : Array<string>(counts[slot]!).fill(code),
          );
          assert.deepStrictEqual(held.sort(), [...entity.holds].sort());
        } else if (entity.type === EntityType.pot) {
          pots++;
          assert.strictEqual(insides.variant, entity.variant);
          assert.deepStrictEqual(
            { item: insides.item, ambush: insides.ambush },
            { item: null, ambush: null, ...entity.hides },
          );
        }
      });
    }
    assert.ok(chests > 3 && pots > 3, `${chests} chests, ${pots} pots`);
  });
});
