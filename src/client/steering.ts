import settings from "./settings.ts";

/** One of the eight directions, or neither way at all. */
export type Heading = [x: number, y: number];

export interface Course {
  /** The way we are going. */
  velocity: Heading;
  /** The way we are looking, which outlasts the walking. */
  direction: Heading;
}

const isSame = (a: Heading, b: Heading) => a[0] === b[0] && a[1] === b[1];
const isStill = ([x, y]: Heading) => !x && !y;

/**
 * Works out the course after a step, or null if it is still the same one, in
 * which case there is nothing to redraw or to tell the server.
 *
 * `pressed` is where the keys point and `moved` is what the walls left of it.
 * We look where we are going, or if walls keep us from going anywhere, at them.
 */
export function steer(
  current: Course,
  pressed: Heading,
  moved: Heading,
): Course | null {
  const direction = [moved, pressed, current.direction].find(
    (heading) => !isStill(heading),
  );
  const next: Course = {
    velocity: moved,
    direction: direction ?? current.direction,
  };
  return isSame(next.velocity, current.velocity) &&
    isSame(next.direction, current.direction)
    ? null
    : next;
}

export interface Walker {
  /** The left edge. */
  x: number;
  /** The bottom edge. */
  y: number;
  /** How far we can go before a wall, on each side. */
  hitmap: [top: number, right: number, bottom: number, left: number];
}

export interface Step {
  x: number;
  y: number;
  /** What the walls left of the way we wanted to go. */
  moved: Heading;
  /** Whether a wall changed our position, by pulling us flush against it. */
  snapped: boolean;
}

const { width, height } = settings.entityPrototypes.avatar;

/**
 * Takes a step of `distance` tiles to where the keys point. A wall that is
 * closer than that stops us right at it.
 */
export function walk(
  { x: fromX, y: fromY, hitmap }: Walker,
  pressed: Heading,
  distance: number,
): Step {
  const [top, right, bottom, left] = hitmap;
  let [headingX, headingY] = pressed;
  let x = fromX;
  let y = fromY;

  // Going both ways at once is no faster than going one way.
  const diagonal = headingX && headingY ? Math.SQRT1_2 : 1;
  let stepX = headingX * distance * diagonal;
  let stepY = headingY * distance * diagonal;

  if (headingX > 0 && x + stepX + width >= right) {
    x = right - width;
    headingX = 0;
  } else if (headingX < 0 && x + stepX <= left) {
    x = left;
    headingX = 0;
  }
  // A wall that takes one way leaves us our full speed for the other.
  if (!headingX) stepY = headingY * distance;

  if (headingY > 0 && y + stepY >= bottom) {
    y = bottom;
    headingY = 0;
  } else if (headingY < 0 && y + stepY - height <= top) {
    y = top + height;
    headingY = 0;
  }
  if (!headingY) stepX = headingX * distance;

  const snapped = x !== fromX || y !== fromY;
  if (headingX) x += stepX;
  if (headingY) y += stepY;
  return { x, y, moved: [headingX, headingY], snapped };
}
