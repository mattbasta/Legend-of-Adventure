import type { Heading } from "../shared/messages.ts";
import * as comm from "./comm.ts";
import * as drawing from "./drawing.ts";
import * as entities from "./entities.ts";
import { FixedStep } from "./fixedStep.ts";
import { FrameLoop } from "./frameLoop.ts";
import * as hitmapping from "./hitmapping.ts";
import * as keys from "./keys.ts";
import * as level from "./level.ts";
import settings from "./settings.ts";
import { steer, walk } from "./steering.ts";

const clock = new FixedStep(
  settings.stepMs,
  settings.maxCatchUpMs,
  performance.now(),
);

/** Two decimals are plenty, and a lot shorter. */
const rounded = (coordinate: number) => Number(coordinate.toFixed(2));

function updateLocation() {
  const { x, y, velocity, direction } = entities.getLocal();
  comm.send({
    type: "move",
    x: rounded(x),
    y: rounded(y),
    velocity,
    direction,
  });
}

function tick(ms: number) {
  // Move Avatar
  let _x: Heading[0] = 0;
  let _y: Heading[1] = 0;
  if (keys.keys.leftArrow) _x = -1;
  else if (keys.keys.rightArrow) _x = 1;
  if (keys.keys.upArrow) _y = -1;
  else if (keys.keys.downArrow) _y = 1;
  const pressed: Heading = [_x, _y];

  const avatar = entities.getLocal();

  if (_x || _y) {
    // If the user can navigate to adjacent regions by walking off the
    // edge, perform those calculations now.
    // TODO: This should be moved to the server.
    // TODO: This should also update location
    if (level.canSlide()) {
      if (_y < 0 && avatar.y < 1.25) {
        avatar.y = level.getH() - 0.5;
        updateLocation();
        level.load(level.getX(), level.getY() - 1);
        return;
      } else if (_y > 0 && avatar.y >= level.getH() - 0.5) {
        avatar.y = settings.entityPrototypes.avatar.height + 0.5;
        updateLocation();
        level.load(level.getX(), level.getY() + 1);
        return;
      } else if (_x < 0 && avatar.x < 0.25) {
        avatar.x = level.getW() - settings.entityPrototypes.avatar.width - 0.5;
        updateLocation();
        level.load(level.getX() - 1, level.getY());
        return;
      } else if (_x > 0 && avatar.x >= level.getW() - 1.25) {
        avatar.x = 0.5;
        updateLocation();
        level.load(level.getX() + 1, level.getY());
        return;
      }
    }
  }

  const { moved, snapped, x, y } = walk(avatar, pressed, settings.speed * ms);
  avatar.x = x;
  avatar.y = y;

  const course = steer(avatar, pressed, moved);
  if (course) {
    avatar.velocity = [...course.velocity];
    avatar.direction = [...course.direction];
    // Start walking on the first stride, or stand still.
    const sprite = entities.getSpriteDirection(...course.direction);
    avatar.position = sprite[moved[0] || moved[1] ? 1 : 0].position;
    avatar.sprite_cycle = 0;
    avatar.cycle_position = 0;
    entities.draw("local");
  }
  // The server works out where we are from the last course we told it, so it
  // cannot know about the last bit of the way to a wall.
  if (course || snapped) updateLocation();

  if (_y) hitmapping.updateAvatarY(avatar);
  if (_x) hitmapping.updateAvatarX(avatar);

  // Perform entity processing
  entities.tick(ms);

  if (_x || _y) level.setCenterPosition();
}

const loop = new FrameLoop({
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (frame) => cancelAnimationFrame(frame),
  update(now) {
    const { steps, skippedMs } = clock.advance(now);
    if (skippedMs) entities.catchUp(skippedMs);
    // A step can walk off the edge of the level, which stops the loop.
    for (let i = 0; i < steps && loop.running; i++) {
      tick(settings.stepMs);
    }
  },
  draw: drawing.draw,
});

export function start() {
  if (loop.running) return;
  clock.reset(performance.now());
  loop.start();
  tick(settings.stepMs);
}
export function stop() {
  loop.stop();
}

level.on("pause", stop);
level.on("unpause", start);

// There are no frames in a hidden tab, but the server keeps a player going in
// the direction it last heard of, through walls and all. So stop first.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  keys.releaseArrows();
  if (loop.running) tick(settings.stepMs);
});
