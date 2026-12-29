import * as comm from "./comm.ts";
import * as drawing from "./drawing.ts";
import * as entities from "./entities.ts";
import { FixedStep } from "./fixedStep.ts";
import { FrameLoop } from "./frameLoop.ts";
import * as hitmapping from "./hitmapping.ts";
import * as keys from "./keys.ts";
import * as level from "./level.ts";
import settings from "./settings.ts";
import { type Heading, steer } from "./steering.ts";

const clock = new FixedStep(
  settings.stepMs,
  settings.maxCatchUpMs,
  performance.now(),
);

function updateLocation() {
  const avatar = entities.getLocal();
  comm.send(
    "loc",
    avatar.x.toFixed(2) +
      ":" +
      avatar.y.toFixed(2) +
      ":" +
      avatar.velocity[0] +
      ":" +
      avatar.velocity[1] +
      ":" +
      avatar.direction[0] +
      ":" +
      avatar.direction[1],
  );
}

function tick(ms: number) {
  const speed = settings.speed * ms;

  // Move Avatar
  let _x = 0;
  let _y = 0;
  if (keys.keys.leftArrow) _x = -1;
  else if (keys.keys.rightArrow) _x = 1;
  if (keys.keys.upArrow) _y = -1;
  else if (keys.keys.downArrow) _y = 1;
  const pressed: Heading = [_x, _y];

  const avatar = entities.getLocal();
  let doSetCenter = false;

  let playerMoving = _x || _y;

  let adjustedX = _x * speed;
  let adjustedY = _y * speed;
  // Adjust for diagonals
  if (_x && _y) {
    adjustedX *= Math.SQRT1_2;
    adjustedY *= Math.SQRT1_2;
  }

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

  const genXHitmap = !!_x;
  const genYHitmap = !!_y;

  // If the player is moving, perform hitmapping. Then reompute whether
  // the player is still moving.
  if (playerMoving) {
    // Perform hit mapping against the terrain.
    const hitmap = avatar.hitmap;
    if (_x) {
      // Are we hitting the right hitmap?
      if (
        _x > 0 &&
        avatar.x + adjustedX + settings.entityPrototypes.avatar.width >=
          hitmap[1]
      ) {
        adjustedX = 0;
        avatar.x = hitmap[1] - settings.entityPrototypes.avatar.width;
        _x = 0;
        doSetCenter = true;
      }
      // What about the left hitmap?
      else if (_x < 0 && avatar.x + adjustedX <= hitmap[3]) {
        adjustedX = 0;
        avatar.x = hitmap[3];
        _x = 0;
        doSetCenter = true;
      }
      // If we aren't moving, adjust our Y speed to what it was.
      if (!_x) {
        adjustedY = _y * speed;
      }
    }

    if (_y) {
      // Are we hitting the bottom hitmap?
      if (_y > 0 && avatar.y + adjustedY >= hitmap[2]) {
        adjustedY = 0;
        avatar.y = hitmap[2];
        _y = 0;
        doSetCenter = true;
      }
      // What about the top hitmap?
      else if (
        _y < 0 &&
        avatar.y + adjustedY - settings.entityPrototypes.avatar.height <=
          hitmap[0]
      ) {
        avatar.y = hitmap[0] + settings.entityPrototypes.avatar.height;
        adjustedY = 0;
        _y = 0;
        doSetCenter = true;
      }
      if (!_y) {
        adjustedX = _x * speed;
      }
    }

    // Recompute whether the player is actually moving. Useful for when
    // we're backed into a corner or something; this will make the
    // player stop walking.
    playerMoving = _x || _y;
  }

  if (playerMoving) {
    avatar.x += adjustedX;
    avatar.y += adjustedY;
    doSetCenter = true;
  }

  const course = steer(avatar, pressed, [_x, _y]);
  if (course) {
    avatar.velocity = [...course.velocity];
    avatar.direction = [...course.direction];
    // Start walking on the first stride, or stand still.
    const sprite = entities.getSpriteDirection(...course.direction);
    avatar.position = sprite[playerMoving ? 1 : 0].position;
    avatar.sprite_cycle = 0;
    avatar.cycle_position = 0;
    entities.draw("local");
    updateLocation();
  }

  if (doSetCenter) {
    if (genYHitmap) hitmapping.updateAvatarY(avatar);
    if (genXHitmap) hitmapping.updateAvatarX(avatar);
  }

  // Perform entity processing
  entities.tick(ms);

  if (doSetCenter) level.setCenterPosition();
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
