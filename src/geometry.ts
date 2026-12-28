/**
 * Where things are, and how far apart.
 *
 * An entity's position is the *bottom left corner* of its body, and y grows
 * downwards, so a body covers x to x + width and y - height to y. That is
 * easy to forget, and it made attacks reach further to one side than to the
 * other. Use these rather than doing the sums on the spot.
 */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Something that takes up room. Every entity is one, and every sighting. */
export interface Body extends Point {
  readonly width: number;
  readonly height: number;
}

export const distanceBetween = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** Where to aim at something, or to reach out from. */
export const middleOf = ({ x, y, width, height }: Body): Point => ({
  x: x + width / 2,
  y: y - height / 2,
});

/** Whether a point is on a body, or no further outside it than `margin`. */
export const isOn = (
  { x, y, width, height }: Body,
  point: Point,
  margin: Point,
): boolean =>
  point.x >= x - margin.x &&
  point.x <= x + width + margin.x &&
  point.y >= y - height - margin.y &&
  point.y <= y + margin.y;
