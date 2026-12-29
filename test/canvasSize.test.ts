import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fitCanvas } from "../src/client/canvasSize.ts";

/** Like a real canvas, it is cleared by any assignment to its size. */
class FakeCanvas {
  clears = 0;
  private size = { width: 300, height: 150 };

  get width() {
    return this.size.width;
  }
  set width(width: number) {
    this.size.width = width;
    this.clears++;
  }
  get height() {
    return this.size.height;
  }
  set height(height: number) {
    this.size.height = height;
    this.clears++;
  }
}

describe("fitCanvas", () => {
  it("gives the canvas its size", () => {
    const canvas = new FakeCanvas();
    fitCanvas(canvas, 1280, 800);
    assert.equal(canvas.width, 1280);
    assert.equal(canvas.height, 800);
  });

  it("leaves a canvas alone that has the size already", () => {
    const canvas = new FakeCanvas();
    fitCanvas(canvas, 1280, 800);
    canvas.clears = 0;
    fitCanvas(canvas, 1280, 800);
    assert.equal(canvas.clears, 0);
  });

  it("follows a change in only one direction", () => {
    const canvas = new FakeCanvas();
    fitCanvas(canvas, 1280, 800);
    fitCanvas(canvas, 1280, 600);
    assert.equal(canvas.width, 1280);
    assert.equal(canvas.height, 600);
  });
});
