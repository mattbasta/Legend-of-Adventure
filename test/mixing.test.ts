import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

import {
  Crowd,
  heardFrom,
  LOOPS,
  loopUrls,
  LoopSwitch,
  volumeAt,
} from "../src/client/mixing.ts";

const WWW = path.join(import.meta.dirname, "../www");

describe("music files", () => {
  it("all exist", () => {
    const missing = LOOPS.flatMap(loopUrls).filter(
      (url) => !existsSync(path.join(WWW, url.replace(/^\/static\//, ""))),
    );
    assert.deepEqual(missing, []);
  });
});

describe("volumeAt", () => {
  it("fades with the square of the distance, to nothing at 25 tiles", () => {
    assert.equal(volumeAt(0), 1);
    assert.equal(volumeAt(12.5), 0.75);
    assert.equal(volumeAt(25), 0);
    assert.equal(volumeAt(100), 0);
  });
});

describe("heardFrom", () => {
  it("puts sounds on the side they are on, but never in one ear only", () => {
    assert.equal(heardFrom(0, 10)!.pan, 0);
    assert.ok(heardFrom(-5, 0)!.pan < 0);
    assert.ok(heardFrom(5, 0)!.pan > 0);
    assert.ok(heardFrom(12, 0)!.pan > heardFrom(5, 0)!.pan);
    assert.equal(heardFrom(22, 0)!.pan, 0.8);
  });

  it("takes away more of what is high the further off it is", () => {
    const lows = [0, 5, 12, 24].map((dy) => heardFrom(0, dy)!.low);
    assert.equal(lows[0], 20_000);
    assert.deepEqual(
      lows.toSorted((a, b) => b - a),
      lows,
    );
    assert.ok(lows.at(-1)! > 1200 && lows.at(-1)! < 1500);
  });

  it("is nothing out of earshot, which can be further away than usual", () => {
    assert.equal(heardFrom(18, 18), null);
    assert.equal(heardFrom(18, 18, 2)!.volume, volumeAt(Math.hypot(9, 9)));
  });
});

describe("Crowd", () => {
  it("lets in the same sound only once in a moment", () => {
    const crowd = new Crowd<string>();
    assert.ok(crowd.enter("bleat", 1));
    assert.ok(!crowd.enter("bleat", 1.03));
    assert.ok(crowd.enter("howl", 1.03));
    assert.ok(crowd.enter("bleat", 1.05));
  });

  it("is full at 24, until somebody leaves", () => {
    const crowd = new Crowd<number>();
    for (let i = 0; i < 24; i++) assert.ok(crowd.enter(i, 0));
    assert.ok(!crowd.enter(24, 0));
    crowd.leave();
    // It did not count as having played.
    assert.ok(crowd.enter(24, 0.01));
    assert.ok(!crowd.enter(25, 0));
  });
});

describe("LoopSwitch", () => {
  /** Loops that are ready to play once they are in `ready`. */
  function setUp() {
    const ready = new Set<string>();
    const playing: string[] = [];
    const music = new LoopSwitch<string, string>({
      start(name) {
        if (!ready.has(name)) return null;
        playing.push(name);
        return name;
      },
      stop: (name) => void playing.splice(playing.indexOf(name), 1),
    });
    return { music, playing, ready };
  }

  it("starts a loop as soon as it can be played", () => {
    const { music, playing, ready } = setUp();
    music.update();
    music.play("day");
    music.update();
    assert.deepEqual(playing, []);
    ready.add("day");
    music.update();
    assert.deepEqual(playing, ["day"]);
  });

  it("does not start a loop twice", () => {
    const { music, playing, ready } = setUp();
    ready.add("day");
    music.play("day");
    music.play("day");
    music.update();
    assert.deepEqual(playing, ["day"]);
  });

  it("keeps the old loop until the new one is ready", () => {
    const { music, playing, ready } = setUp();
    ready.add("day");
    music.play("day");
    music.play("night");
    assert.deepEqual(playing, ["day"]);
    ready.add("night");
    music.update();
    assert.deepEqual(playing, ["night"]);
  });

  it("plays only the last of several asked for in a row", () => {
    const { music, playing, ready } = setUp();
    ready.add("day").add("night").add("cave");
    music.play("day");
    music.play("night");
    music.play("cave");
    assert.deepEqual(playing, ["cave"]);
  });
});
