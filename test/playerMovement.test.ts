import { afterEach, beforeEach, describe, it, mock } from "node:test";
import * as assert from "assert";

import { Player, PLAYER_SPEED } from "../src/entities/player.ts";
import type { Point } from "../src/geometry.ts";
import { disposeAllRegions, getRegion } from "../src/regions.ts";
import type { Heading } from "../src/shared/messages.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";
import { FakeClient } from "./support/fakeClient.ts";

const TICK_MS = 100;

function assertAt({ x, y }: Player, wantX: number, wantY: number) {
  assert.ok(
    Math.abs(x - wantX) < 1e-9 && Math.abs(y - wantY) < 1e-9,
    `expected to be at ${wantX},${wantY}, not ${x},${y}`,
  );
}

/**
 * Clients report where they are only when they turn or stop, so in between the
 * server has to keep a walking player moving as fast as the client does.
 */
describe("a player between location reports", () => {
  let now: number;
  let player: Player;
  let client: FakeClient;

  beforeEach(() => {
    now = 1_000_000;
    mock.method(Date, "now", () => now);

    const region = getRegion(WorldType.Overworld, RegionType.Field, 0, 0)!;
    clearInterval(region.ticker);
    client = new FakeClient();
    player = new Player(client);
  });
  afterEach(() => {
    disposeAllRegions();
    mock.restoreAll();
  });

  const tick = (times: number) => {
    for (let i = 0; i < times; i++) {
      now += TICK_MS;
      player.tick(now, player.region.view());
    }
  };

  it("advances at PLAYER_SPEED tiles per millisecond", () => {
    client.say({
      type: "move",
      x: 40,
      y: 40,
      velocity: [1, 0],
      direction: [1, 0],
    });
    tick(5);
    assertAt(player, 40 + PLAYER_SPEED * 5 * TICK_MS, 40);
  });

  it("goes no faster along a diagonal", () => {
    client.say({
      type: "move",
      x: 40,
      y: 40,
      velocity: [1, -1],
      direction: [1, -1],
    });
    tick(5);
    const each = PLAYER_SPEED * 5 * TICK_MS * Math.SQRT1_2;
    assertAt(player, 40 + each, 40 - each);
  });

  it("does not count time spent standing still", () => {
    client.say({
      type: "move",
      x: 40,
      y: 40,
      velocity: [0, 0],
      direction: [1, 0],
    });
    tick(20);
    assertAt(player, 40, 40);

    client.say({
      type: "move",
      x: 40,
      y: 40,
      velocity: [1, 0],
      direction: [1, 0],
    });
    tick(1);
    assertAt(player, 40 + PLAYER_SPEED * TICK_MS, 40);
  });

  it("starts again from wherever the client says it is", () => {
    client.say({
      type: "move",
      x: 40,
      y: 40,
      velocity: [1, 0],
      direction: [1, 0],
    });
    tick(3);
    client.say({
      type: "move",
      x: 42,
      y: 41,
      velocity: [0, 0],
      direction: [1, 0],
    });
    tick(3);
    assertAt(player, 42, 41);
  });
});

describe("a player who walks through a portal", () => {
  const FIELD = "overworld,field:1:0";
  const DUNGEON = `${FIELD},dungeon:0:0`;
  const UP: Heading = [0, -1];
  const DOWN: Heading = [0, 1];

  let now: number;
  let player: Player;
  let client: FakeClient;

  beforeEach(() => {
    now = 1_000_000;
    mock.method(Date, "now", () => now);
    client = new FakeClient();
    player = new Player(client);
  });
  afterEach(() => {
    disposeAllRegions();
    mock.restoreAll();
  });

  /** Reports a new course from wherever the server has the player by now. */
  const head = (velocity: Heading, { x, y }: Point = player) =>
    client.say({ type: "move", x, y, velocity, direction: UP });

  /** Every region the player gets to over so many ticks. */
  const crossings = (ticks: number) => {
    const visited: string[] = [];
    for (let i = 0; i < ticks; i++) {
      const { region } = player;
      now += TICK_MS;
      player.tick(now, region.view());
      if (player.region !== region) {
        visited.push(player.region.id);
      }
    }
    return visited;
  };

  /** Goes in from `x`, `y`, which has to be on the entrance, and stops. */
  const enterDungeon = (x: number, y: number) => {
    client.chat(`/tel ${x} ${y} ${FIELD}`);
    assert.deepStrictEqual(crossings(1), [DUNGEON]);
  };

  it("stands still inside, whether or not its client has said so yet", () => {
    client.chat(`/tel 37 77 ${FIELD}`);
    head(UP);
    assert.deepStrictEqual(crossings(20), [DUNGEON]);
    assertAt(player, 14, 14);
  });

  it("stands still a tile clear of the entrance on coming out", () => {
    enterDungeon(37, 74);
    head(UP, { x: 12, y: 16 });
    assert.deepStrictEqual(crossings(20), [FIELD]);
    assertAt(player, 37, 75);
  });

  it("comes out clear of an entrance it went into from the side", () => {
    enterDungeon(36, 72);
    head(UP, { x: 12, y: 13 });
    assert.deepStrictEqual(crossings(20), [FIELD]);
    assertAt(player, 36, 75);
  });

  it("can go straight back by walking on", () => {
    enterDungeon(37, 74);
    head(UP);
    assert.deepStrictEqual(crossings(20), [FIELD]);
    head(UP);
    assert.deepStrictEqual(crossings(20), [DUNGEON]);
  });

  it("is heard once at both ends", () => {
    const [outside, inside] = [new FakeClient(), new FakeClient()];
    for (const [bystander, place] of [
      [outside, `30 77 ${FIELD}`],
      [inside, `20 20 ${DUNGEON}`],
    ] as const) {
      new Player(bystander);
      bystander.chat(`/tel ${place}`);
    }
    const heard = () =>
      [client, outside, inside].map(
        (who) =>
          who.ofType("sound").filter(({ sound }) => sound === "portal").length,
      );

    client.chat(`/tel 37 77 ${FIELD}`);
    head(UP);
    assert.deepStrictEqual(crossings(20), [DUNGEON]);
    assert.deepStrictEqual(heard(), [1, 1, 1]);

    head(UP);
    assert.deepStrictEqual(crossings(20), [FIELD]);
    assert.deepStrictEqual(heard(), [2, 2, 2]);
  });

  it("stands still on either side of a house door", () => {
    const region = getRegion(WorldType.Overworld, RegionType.Field, 0, 0)!;
    const door = [...region.terrain.portals].find(({ target }) =>
      target.startsWith("house"),
    )!;
    client.chat(`/tel ${door.x} ${door.y + 4} ${region.id}`);
    head(UP);
    assert.deepStrictEqual(crossings(20), [`${region.id},${door.target}`]);
    assertAt(player, door.destX, door.destY);

    head(DOWN);
    assert.deepStrictEqual(crossings(20), [region.id]);
    assertAt(player, door.x, door.y + 3);
  });

  it("keeps walking over the edge of a region, which is no portal", () => {
    client.chat("/tel 99 50 overworld,field:0:0");
    head([1, 0]);
    client.say({ type: "slide", x: 1, y: 0, arrival: { x: 0.5, y: 50 } });
    assert.deepStrictEqual(crossings(4), []);
    assert.strictEqual(player.region.id, FIELD);
    assertAt(player, 0.5 + PLAYER_SPEED * 4 * TICK_MS, 50);
  });
});
