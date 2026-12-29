import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

import {
  LOOPS,
  loopUrls,
  LoopSwitch,
  SOUNDS,
  soundUrls,
  volumeAt,
} from "../src/client/mixing.ts";

const WWW = path.join(import.meta.dirname, "../www");

describe("sound files", () => {
  it("all exist", () => {
    const urls = [...SOUNDS.flatMap(soundUrls), ...LOOPS.flatMap(loopUrls)];
    const missing = urls.filter(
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
