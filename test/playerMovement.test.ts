import { afterEach, beforeEach, describe, it, mock } from "node:test";
import * as assert from "assert";

import { Player, PLAYER_SPEED } from "../src/entities/player.ts";
import { disposeAllRegions, getRegion } from "../src/regions.ts";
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
