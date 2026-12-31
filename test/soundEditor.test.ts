import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { nudge, START_NAMES, startFrom } from "../src/client/editor/explore.ts";
import { History } from "../src/client/editor/history.ts";
import {
  fromPosition,
  LOG_STEPS,
  toPosition,
} from "../src/client/editor/scale.ts";
import { GAME_PATCHES } from "../src/client/synth/gamePatches.ts";
import {
  parsePatch,
  type Setting,
  SETTING_NAMES,
  SETTINGS,
  TWEAKS,
} from "../src/client/synth/patch.ts";
import { render } from "../src/client/synth/render.ts";

describe("sliders", () => {
  const all: [string, Setting][] = [
    ...Object.entries(SETTINGS),
    ...Object.entries(TWEAKS),
  ];

  it("reach both ends, and begin somewhere between", () => {
    for (const [name, setting] of all) {
      const { min, max, initial } = setting;
      assert.equal(fromPosition(setting, 0), min, name);
      assert.equal(fromPosition(setting, 1), max, name);
      assert.ok(initial >= min && initial <= max, name);
      assert.equal(
        fromPosition(setting, toPosition(setting, initial)),
        initial,
        name,
      );
    }
  });

  it("stay where they were put", () => {
    for (const [name, setting] of all) {
      for (let i = 0; i <= LOG_STEPS; i++) {
        const value = fromPosition(setting, i / LOG_STEPS);
        const again = fromPosition(setting, toPosition(setting, value));
        assert.equal(again, value, name);
        assert.ok(String(value).length <= 7, `${name} is ${value}`);
      }
    }
  });
});

describe("finding a sound", () => {
  const isSound = (patch: ReturnType<typeof nudge>, name: string) => {
    // Reading it changes nothing, so it is as tidy as what is in a file.
    assert.deepEqual(parsePatch(patch, name), patch);
    assert.ok(render(patch, {}, 8000).every(Number.isFinite), name);
  };

  it("starts from something valid, and different each time", () => {
    for (const name of START_NAMES) {
      const sounds = Array.from({ length: 20 }, () => startFrom(name));
      for (const sound of sounds) isSound(sound, name);
      assert.ok(new Set(sounds.map((s) => JSON.stringify(s))).size > 5, name);
    }
  });

  it("goes on by moving what is set, a little", () => {
    for (const [name, patch] of Object.entries(GAME_PATCHES)) {
      const moved = nudge(patch);
      isSound(moved, name);
      assert.notDeepEqual(moved, patch);
      assert.deepEqual(moved.vary, patch.vary);
      patch.layers.forEach((layer, i) => {
        const next = moved.layers[i]!;
        assert.equal(next.wave, layer.wave);
        assert.equal(next.times, layer.times);
        for (const setting of SETTING_NAMES) {
          const [before, after] = [layer, next].map((l) =>
            toPosition(
              SETTINGS[setting],
              l[setting] ?? SETTINGS[setting].initial,
            ),
          );
          assert.ok(Math.abs(before! - after!) < 0.08, `${name} ${setting}`);
        }
      });
    }
  });
});

describe("History", () => {
  it("goes back and forth, until something new happens", () => {
    const history = new History("a");
    assert.ok(!history.canUndo && !history.canRedo);
    history.push("b");
    history.push("c");
    history.undo();
    history.undo();
    history.undo();
    assert.equal(history.current, "a");
    history.redo();
    assert.equal(history.current, "b");
    assert.ok(history.canUndo && history.canRedo);
    history.push("d");
    assert.ok(!history.canRedo);
    history.undo();
    assert.equal(history.current, "b");
  });
});
