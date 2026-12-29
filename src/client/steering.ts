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
