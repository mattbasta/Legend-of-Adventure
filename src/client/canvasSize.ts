/**
 * Gives a canvas a size, if it does not have it already. Assigning the size
 * of a canvas clears it, even when the size stays the same, so this should
 * only be done right before painting it.
 */
export function fitCanvas(
  canvas: { width: number; height: number },
  width: number,
  height: number,
): void {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}
