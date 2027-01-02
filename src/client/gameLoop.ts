import * as comm from "./comm.ts";
import * as drawing from "./drawing.ts";
import * as entities from "./entities.ts";
import { FixedStep } from "./fixedStep.ts";
import { FrameLoop } from "./frameLoop.ts";
import * as level from "./level.ts";
import settings from "./settings.ts";
import * as sound from "./sound.ts";

export interface GameLoopOptions {
  /** Moves the game on by this much. */
  step(ms: number): void;
  /** The entity that `step` moves by itself, if any; see `entities.tick`. */
  steered: string | null;
}

/** Runs the game, and draws it, for as long as there is a level to see. */
export function runGame({ step, steered }: GameLoopOptions): FrameLoop {
  const clock = new FixedStep(
    settings.stepMs,
    settings.maxCatchUpMs,
    performance.now(),
  );

  const update = (now: number) => {
    const { steps, skippedMs } = clock.advance(now);
    if (skippedMs) entities.catchUp(skippedMs, steered);
    // A step can walk off the edge of the level, which stops the loop.
    for (let i = 0; i < steps && loop.running; i++) {
      step(settings.stepMs);
      sound.walk(settings.stepMs);
    }
  };
  const loop: FrameLoop = new FrameLoop({
    requestFrame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (frame) => cancelAnimationFrame(frame),
    update,
    draw: drawing.draw,
  });

  // A hidden tab gets no frames, but what comes in is about where everything is
  // now: what is said nearby, for one.
  comm.connection.on("receiving", () => {
    if (document.hidden && loop.running) update(performance.now());
  });

  level.on("pause", () => loop.stop());
  level.on("unpause", () => {
    if (loop.running) return;
    clock.reset(performance.now());
    loop.start();
    step(settings.stepMs);
  });
  return loop;
}
