/**
 * The font for text on a canvas: names and item counts. It comes from
 * `www/fonts.css`, and is drawn at twice its size, so that one of its pixels
 * covers two of ours.
 */
export const LABEL_FONT = '22px "Pixelify Sans", monospace';

/** How far capitals reach above the baseline in that font. */
export const LABEL_CAP_HEIGHT = 14;

let settled = false;

/**
 * Whether to draw text yet. A canvas does not wait for the font: it would use
 * another. If ours cannot be had, the other one will do.
 */
export const canDrawLabels = () => settled;

/** Resolves once there is an answer, whichever it is. */
export const labelFontSettled = document.fonts
  .load(LABEL_FONT)
  .catch(reportError)
  .then(() => {
    settled = true;
  });
