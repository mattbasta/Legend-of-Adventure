import { describe, it } from "node:test";
import * as assert from "assert";

import { Animat } from "../src/entities/animat.ts";
import { Inert } from "../src/entities/components/dispositions/inert.ts";
import { Item, ITEM_DESPAWN_MS, ITEM_SIZE } from "../src/entities/item.ts";
import { Chest } from "../src/entities/props/chest.ts";
import { Pot } from "../src/entities/props/pot.ts";
import { Wolf } from "../src/entities/species/wolf.ts";
import type { SpeciesTraits } from "../src/entities/types.ts";
import { Event, EventType } from "../src/events.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const PLAYER = { eid: "p1", type: EntityType.player } as const;

/** The first line of an item's `add` frame, as the client would parse it. */
const announced = (region: FakeRegion) =>
  region
    .eventsOfType(EventType.REGION_ENTRANCE)
    .map((event) => JSON.parse(event.body.split("\n")[0]!))
    .filter((record) => record.type === EntityType.item);

describe("Item", () => {
  it("describes itself for the client", () => {
    const region = new FakeRegion();
    const item = Item.drop(region, "f5", 50, 50);
    assert.deepStrictEqual(announced(region), [
      {
        eid: item.eid,
        type: "item",
        x: 50,
        y: 50,
        width: 0.45,
        height: 0.45,
        proto: "item",
        code: "f5",
        clip: { x: 0, y: 24, width: 22.5, height: 22.5 },
      },
    ]);
  });

  it("clips its sprite out of the sheet by item code", () => {
    const region = new FakeRegion();
    const cell = (code: string) => {
      const { x, y } = new Item(region, code).describe().clip!;
      return [x / 24, y / 24];
    };
    assert.deepStrictEqual(cell("f0"), [0, 0]);
    assert.deepStrictEqual(cell("f7"), [2, 1]);
    assert.deepStrictEqual(cell("p0"), [0, 5]);
    assert.deepStrictEqual(cell("p10"), [0, 7]);
    assert.deepStrictEqual(cell("wsw.plain.1"), [5, 0]);
    assert.deepStrictEqual(cell("wst.ancie.10"), [18, 5]);
  });

  it("cannot be made from an invalid code", () => {
    const region = new FakeRegion();
    for (const code of [
      "",
      "x1",
      "f",
      "f5x",
      "wsw",
      "wsw.plain",
      "wsw.plain.x",
      "wsw.shiny.3",
      "wzz.plain.3",
      "wsw.plain.3.4",
    ]) {
      assert.throws(
        () => Item.drop(region, code, 50, 50),
        /invalid item code/,
        code,
      );
    }
    assert.deepStrictEqual(region.broadcasts, [], "nothing was announced");
  });

  it("says what is wrong with an invalid code", () => {
    assert.throws(
      () => new Item(new FakeRegion(), "wsw.shiny.3"),
      (err: Error) =>
        err.cause instanceof Error && err.cause.message.includes("forged"),
    );
  });

  it("is picked up by whoever comes within half a tile, from any side", () => {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const region = new FakeRegion();
      // Its middle is at 50,50.
      const half = ITEM_SIZE / 2;
      const item = Item.drop(region, "f5", 50 - half, 50 + half);
      const player = region.addDummy({ ...PLAYER, x: 0, y: 0 });
      const pockets = region.givePockets(player.eid, 5);
      /** Puts the player's middle that far from the item's. */
      const standOff = (tiles: number) => {
        player.x = 49.5 + dx * tiles;
        player.y = 50.5 + dy * tiles;
      };

      standOff(0.55);
      region.advance(1000);
      assert.ok(region.has(item.eid), `out of reach from ${dx},${dy}`);
      assert.strictEqual(pockets.numItems(), 0);

      standOff(0.45);
      region.tick();
      assert.ok(!region.has(item.eid), `within reach from ${dx},${dy}`);
      assert.deepStrictEqual([pockets.slots[0], pockets.counts[0]], ["f5", 1]);
      assert.deepStrictEqual(
        region.eventsOfType(EventType.REGION_EXIT).map((event) => event.body),
        [item.eid],
      );

      region.advance(1000);
      assert.strictEqual(pockets.counts[0], 1, "collected exactly once");
    }
  });

  it("goes to the nearest of several collectors", () => {
    const region = new FakeRegion();
    region.addDummy({ eid: "far", type: "player", x: 50.4, y: 50 });
    region.addDummy({ eid: "near", type: "player", x: 50.1, y: 50 });
    const far = region.givePockets("far", 5);
    const near = region.givePockets("near", 5);
    Item.drop(region, "f5", 50, 50);

    region.tick();
    assert.deepStrictEqual([near.numItems(), far.numItems()], [1, 0]);
  });

  it("stays put when the inventory is full, until there is room", () => {
    const region = new FakeRegion();
    const player = region.addDummy({ ...PLAYER, x: 50, y: 50 });
    const pockets = region.givePockets(player.eid, 1);
    pockets.give("wsw.plain.1");
    const item = Item.drop(region, "f5", 50, 50);

    region.advance(1000);
    assert.ok(region.has(item.eid));
    assert.deepStrictEqual(pockets.slots, ["wsw.plain.1"]);

    pockets.remove(0);
    region.tick();
    assert.ok(!region.has(item.eid));
    assert.deepStrictEqual(pockets.slots, ["f5"]);
  });

  it("is passed over by things that do not pick items up", () => {
    const region = new FakeRegion();
    region.addDummy({ eid: "s1", type: "sheep", x: 50, y: 50 });
    const first = Item.drop(region, "f5", 50, 50);
    const second = Item.drop(region, "f5", 50, 50);

    region.advance(1000);
    assert.ok(region.has(first.eid) && region.has(second.eid));
  });

  it("despawns after ten minutes", () => {
    const region = new FakeRegion();
    const item = Item.drop(region, "f5", 50, 50);

    region.advance(ITEM_DESPAWN_MS - TICK_MS);
    assert.ok(region.has(item.eid));
    region.tick();
    assert.ok(!region.has(item.eid));
    assert.strictEqual(region.eventsOfType(EventType.REGION_EXIT).length, 1);
  });
});

const PINATA: SpeciesTraits = {
  health: 10,
  size: [1, 1],
  speed: 0,
  proto: "animal",
  image: "sheep",
  hurtParticle: "bloodspatter",
  disposition: new Inert(),
};

/** Dies in one blow and has a great deal to drop. */
class Pinata extends Animat {
  override get type(): EntityType {
    return EntityType.sheep;
  }
  protected override getTraits(): SpeciesTraits {
    return PINATA;
  }
  protected override drops(): readonly string[] {
    return Array.from({ length: 200 }, () => "f5");
  }
}

describe("where an item came from", () => {
  /** What somebody who walks in now is told about it. */
  const introduced = (item: Item) => JSON.parse(String(item));

  it("is the middle of whoever tossed it", () => {
    const region = new FakeRegion();
    const owner = { x: 50, y: 50, width: 1, height: 1 };
    Item.toss(region, "f5", owner, 1, 0);

    const [{ x, y, from }] = announced(region);
    assert.deepStrictEqual([x, y], [51, 50]);
    // An item there has its middle at 50.5, 49.5.
    assert.deepStrictEqual(from, {
      x: 50.5 - ITEM_SIZE / 2,
      y: 49.5 + ITEM_SIZE / 2,
    });
  });

  it("does not change where a wall makes it land", () => {
    const region = new FakeRegion();
    region.hitmap.set(51, 49);
    const owner = { x: 50, y: 50, width: 1, height: 1 };
    Item.toss(region, "f5", owner, 1, 0);

    const [{ x, y }] = announced(region);
    assert.deepStrictEqual([x, y], [51 - ITEM_SIZE, 50]);
  });

  it("is said once, and not to whoever comes in later", () => {
    const region = new FakeRegion();
    const owner = { x: 50, y: 50, width: 1, height: 1 };
    const item = Item.toss(region, "f5", owner, 1, 0);

    const [{ from, ...rest }] = announced(region);
    assert.ok(from);
    assert.deepStrictEqual(introduced(item), rest);
  });

  it("goes unsaid when nobody says", () => {
    const region = new FakeRegion();
    Item.drop(region, "f5", 50, 50);
    assert.ok(!("from" in announced(region)[0]));
  });

  it("is the body, for everything scattered by a death", () => {
    const region = new FakeRegion();
    region.place(new Wolf(region), 50, 50).die();
    const [{ from }] = announced(region);
    assert.deepStrictEqual(from, {
      x: 50.5 - ITEM_SIZE / 2,
      y: 49.5 + ITEM_SIZE / 2,
    });
  });

  it("is the middle of the chest or pot it was in", () => {
    const from = { x: 50.5 - ITEM_SIZE / 2, y: 49.5 + ITEM_SIZE / 2 };
    const blow = new Event(EventType.DIRECT_ATTACK, "50.5 49.5 null", {
      eid: "p1",
    });

    const chestRegion = new FakeRegion();
    chestRegion.place(new Chest(chestRegion), 50, 50).give("f5");
    chestRegion.broadcast(blow);
    chestRegion.tick();
    assert.deepStrictEqual(announced(chestRegion)[0].from, from);

    const potRegion = new FakeRegion();
    potRegion.place(new Pot(potRegion, 0), 50, 50).hide({ item: "f5" });
    potRegion.broadcast(blow);
    potRegion.tick();
    assert.deepStrictEqual(announced(potRegion)[0].from, from);
  });
});

describe("death drops", () => {
  const kill = (region: FakeRegion) => {
    region.broadcast(
      new Event(EventType.DIRECT_ATTACK, "50 50 null", { eid: "p1" }),
    );
    region.tick();
  };

  it("scatter within a tile and a half of the body", () => {
    const region = new FakeRegion();
    const pinata = region.place(new Pinata(region), 50, 50);
    kill(region);

    assert.ok(!region.has(pinata.eid));
    const { items } = region;
    assert.strictEqual(items.length, 200);
    for (const axis of ["x", "y"] as const) {
      const offsets = items.map((item) => item[axis] - 50);
      const [least, most] = [Math.min(...offsets), Math.max(...offsets)];
      assert.ok(least >= -1.5 && most <= 1.5, `${axis}: ${least}..${most}`);
      // Scattered, that is, and not merely dropped in a heap.
      assert.ok(least < -1.2 && most > 1.2, `${axis}: ${least}..${most}`);
    }
  });

  it("stay on this side of the walls, corners included", () => {
    // A one-tile cell with open ground all around it.
    const cell = new FakeRegion();
    cell.hitmap.fillArea(49, 48, 3, 3);
    cell.hitmap.unset(50, 49);
    // A lone pillar diagonally up and to the right of the body.
    const corner = new FakeRegion();
    corner.hitmap.set(51, 48);

    for (const region of [cell, corner]) {
      region.place(new Pinata(region), 50, 50);
      kill(region);
      assert.strictEqual(region.items.length, 200);
      for (const { x, y } of region.items) {
        assert.ok(
          region.hitmap.fits(x, y, ITEM_SIZE, ITEM_SIZE),
          `in a wall at ${x}, ${y}`,
        );
      }
    }
    assert.ok(
      cell.items.every(
        ({ x, y }) => x >= 50 && x < 51 && y > 49 && y <= 50.00001,
      ),
      "an item got out of the cell",
    );
  });

  it("skip an invalid code without keeping the body around", () => {
    class Smuggler extends Pinata {
      protected override drops(): readonly string[] {
        return ["f5", "contraband", "f6"];
      }
    }
    const region = new FakeRegion();
    const smuggler = region.place(new Smuggler(region), 50, 50);
    kill(region);

    assert.deepStrictEqual(
      region.items.map((item) => item.code),
      ["f5", "f6"],
    );
    assert.ok(!region.has(smuggler.eid));
  });

  it("are announced where they landed, after the death", () => {
    const region = new FakeRegion();
    const wolf = region.place(new Wolf(region), 50, 50);
    wolf.die();

    const [item] = region.items;
    assert.strictEqual(item?.code, "f5");
    assert.deepStrictEqual(
      announced(region).map(({ x, y }) => [x, y]),
      [[item.x, item.y]],
    );
    const order = region.broadcasts.map((event) => event.type);
    assert.ok(order.indexOf("ded") < order.lastIndexOf("add"));
    assert.ok(order.lastIndexOf("add") < order.indexOf("del"));
    assert.ok(!region.has(wolf.eid));
  });
});
