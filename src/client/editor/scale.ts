import type { Setting } from "../synth/patch.ts";

/** How finely a logarithmic slider is divided. */
export const LOG_STEPS = 240;

const round = (value: number, { min, max, step }: Setting) => {
  const steps = Math.round(value / step) * step;
  // Without the likes of 0.30000000000000004, which would end up in files.
  return Number(Math.min(Math.max(steps, min), max).toFixed(4));
};

/** Where a value is between the ends of its slider, from 0 to 1. */
export function toPosition(setting: Setting, value: number): number {
  const { min, max, log } = setting;
  return log
    ? Math.log(value / min) / Math.log(max / min)
    : (value - min) / (max - min);
}

export function fromPosition(setting: Setting, position: number): number {
  const { min, max, log } = setting;
  const value = log
    ? min * (max / min) ** position
    : min + (max - min) * position;
  return round(value, setting);
}
