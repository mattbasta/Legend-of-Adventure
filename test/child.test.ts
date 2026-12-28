import { describe, it } from "node:test";
import * as assert from "assert";

import { TICKLING_FINGERS } from "../src/entities/constants.ts";
import { Bully } from "../src/entities/species/bully.ts";
import { Child } from "../src/entities/species/child.ts";
import type { Point } from "../src/entities/types.ts";
import { EventType } from "../src/events.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const NAMES = ["Susie", "Elton", "Mavis", "Sam", "Little Billy"];
const SPRITES = ["child1", "child2"];

/** How far from the middle a child goes before it wants to be back there. */
const NERVOUS_DISTANCE = 20;
/** The furthest it can get in one drift: 4 seconds at 0.004 tiles a ms. */
const ONE_DRIFT = 16;

const makeChild = (region: FakeRegion, x = 50, y = 50): Child =>
  region.place(new Child(region), x, y);

const addDummy = (region: FakeRegion, type: EntityType, x: number, y: number) =>
  region.addDummy({ eid: type, type, x, y });

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** How far it is from the middle of the region, on whichever axis is worse. */
const strayed = (region: FakeRegion, { x, y }: Point): number =>
  Math.max(Math.abs(x - region.width / 2), Math.abs(y - region.height / 2));

describe("Child", () => {
  it("draws a name and a sprite at random", () => {
    const names = new Set<string>();
    const sprites = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const { image, nametag, ...rest } = makeChild(
        new FakeRegion({ seed }),
      ).describe();
      names.add(nametag!);
      sprites.add(image!);
      assert.deepStrictEqual(rest, { proto: "avatar", speed: 0.004 });
    }
    assert.deepStrictEqual([...names].sort(), [...NAMES].sort());
    assert.deepStrictEqual([...sprites].sort(), SPRITES);
  });

  it("keeps the same name and sprite for life", () => {
    const region = new FakeRegion();
    const child = makeChild(region);
    region.advance(30_000);

    const frames = region.broadcasts
      .filter(
        ({ type, origin }) =>
          origin?.eid === child.eid &&
          (type === EventType.ENTITY_UPDATE ||
            type === EventType.REGION_ENTRANCE),
      )
      .map(({ body }) => JSON.parse(body.split("\n")[0]!));
    assert.ok(frames.length > 5);
    assert.strictEqual(new Set(frames.map(({ image }) => image)).size, 1);
    assert.strictEqual(new Set(frames.map(({ nametag }) => nametag)).size, 1);
  });

  it("runs from a bully on sight", () => {
    for (let seed = 0; seed < 10; seed++) {
      const region = new FakeRegion({ seed });
      const child = makeChild(region);
      const bully = addDummy(region, EntityType.bully, 45, 50);
      region.advance(3000);
      assert.ok(distance(child, bully) > 12, `seed ${seed}`);
    }
  });

  it("is afraid of nobody else", () => {
    const wander = (type: EntityType | null) => {
      const region = new FakeRegion();
      const child = makeChild(region);
      if (type) {
        addDummy(region, type, 51, 50);
      }
      region.advance(10_000);
      return region.locationUpdates(child.eid);
    };
    const alone = wander(null);
    assert.ok(alone.length > 0);
    for (const type of Object.values(EntityType)) {
      if (type !== EntityType.bully) {
        assert.deepStrictEqual(wander(type), alone, type);
      }
    }
  });

  it("runs from whoever hits it, or only tickles it", () => {
    for (const [weapon, health] of [
      ["null", 90],
      [TICKLING_FINGERS, 100],
    ] as const) {
      const region = new FakeRegion();
      const child = makeChild(region);
      // Not somebody it would have run from otherwise.
      const player = addDummy(region, EntityType.player, 49, 50);
      region.strike(player.eid, child, weapon);
      region.advance(3000);
      assert.strictEqual(child.vitals.health, health, weapon);
      assert.ok(distance(child, player) > 8, weapon);
    }
  });

  it("heads back when it is more than 20 tiles out, on either axis", () => {
    for (const [x, y] of [
      [90, 50],
      [50, 10],
      [10, 90],
    ] as const) {
      const region = new FakeRegion();
      const child = makeChild(region, x, y);
      region.advance(30_000);
      assert.ok(
        strayed(region, child) <= NERVOUS_DISTANCE,
        `still at ${child.x}, ${child.y} from ${x}, ${y}`,
      );
    }
  });

  it("then stays around the middle, give or take one drift", () => {
    const region = new FakeRegion();
    const child = makeChild(region);
    for (let t = 0; t < 300_000; t += TICK_MS) {
      region.tick();
      assert.ok(strayed(region, child) <= NERVOUS_DISTANCE + ONE_DRIFT);
    }
  });

  it("walks around a wall to get home", () => {
    const region = new FakeRegion();
    region.hitmap.fillArea(75, 40, 1, 20);
    const child = makeChild(region, 80, 50);
    region.advance(30_000);
    assert.ok(child.x < 75, `at ${child.x}, ${child.y}`);
  });

  it("drifts about regardless when the middle cannot be reached", () => {
    const region = new FakeRegion();
    region.hitmap.fillArea(45, 45, 10, 10);
    const child = makeChild(region, 90, 50);
    region.advance(20_000);
    assert.ok(region.locationUpdates(child.eid).length > 5);
  });
});

describe("a bully chasing a child", () => {
  /** Both are real; the bully starts five tiles west of the child. */
  function chase(options: { size: number; seed: number }) {
    const { size, seed } = options;
    const region = new FakeRegion({ width: size, height: size, seed });
    const child = makeChild(region, size / 2, size / 2);
    const bully = region.place(new Bully(region), size / 2 - 5, size / 2);
    return { region, child, bully };
  }

  it("keeps after it in the open, but cannot close the gap", () => {
    for (let seed = 0; seed < 10; seed++) {
      const { region, child, bully } = chase({ size: 100, seed });
      const from = { x: bully.x, y: bully.y };
      region.advance(4000);
      assert.ok(distance(bully, from) > 5, `seed ${seed}: gave no chase`);
      assert.ok(distance(bully, child) > 3, `seed ${seed}: caught it`);
      assert.deepStrictEqual(region.eventsOfType(EventType.DIRECT_ATTACK), []);
    }
  });

  it("catches one with nowhere to go, which squirms free unhurt", () => {
    for (let seed = 0; seed < 10; seed++) {
      const { region, child, bully } = chase({ size: 12, seed });
      const caught = () =>
        region.eventsOfType(EventType.DIRECT_ATTACK).length > 0;
      while (!caught()) {
        region.tick();
        assert.ok(region.now < 30_000, `seed ${seed}: never caught it`);
      }
      const from = { x: child.x, y: child.y };
      region.advance(1000);
      assert.ok(distance(child, from) > 0, `seed ${seed}: took it lying down`);
      region.advance(30_000);
      assert.ok(region.has(child.eid) && region.has(bully.eid));
      assert.strictEqual(child.vitals.health, 100);
    }
  });
});
