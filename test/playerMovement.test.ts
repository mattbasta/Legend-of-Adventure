import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import * as assert from "assert";

import type { WebSocket } from "ws";

import { Player, PLAYER_SPEED } from "../src/entities/player.ts";
import { disposeAllRegions, getRegion } from "../src/regions.ts";
import { RegionType, WorldType } from "../src/terrainGen/constants.ts";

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
  let say: (frame: string) => void;

  beforeEach(() => {
    now = 1_000_000;
    mock.method(Date, "now", () => now);

    const region = getRegion(WorldType.Overworld, RegionType.Field, 0, 0)!;
    clearInterval(region.ticker);
    const socket = Object.assign(new EventEmitter(), { send: () => {} });
    player = new Player(socket as unknown as WebSocket);
    say = (frame) => socket.emit("message", Buffer.from(frame), false);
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
    say("loc\n40:40:1:0:1:0");
    tick(5);
    assertAt(player, 40 + PLAYER_SPEED * 5 * TICK_MS, 40);
  });

  it("goes no faster along a diagonal", () => {
    say("loc\n40:40:1:-1:1:-1");
    tick(5);
    const each = PLAYER_SPEED * 5 * TICK_MS * Math.SQRT1_2;
    assertAt(player, 40 + each, 40 - each);
  });

  it("does not count time spent standing still", () => {
    say("loc\n40:40:0:0:1:0");
    tick(20);
    assertAt(player, 40, 40);

    say("loc\n40:40:1:0:1:0");
    tick(1);
    assertAt(player, 40 + PLAYER_SPEED * TICK_MS, 40);
  });

  it("starts again from wherever the client says it is", () => {
    say("loc\n40:40:1:0:1:0");
    tick(3);
    say("loc\n42:41:0:0:1:0");
    tick(3);
    assertAt(player, 42, 41);
  });
});
