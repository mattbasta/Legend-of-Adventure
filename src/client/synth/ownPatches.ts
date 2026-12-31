import * as storage from "../storage.ts";
import {
  formatOwn,
  GAME_PATCHES,
  type Patches,
  withOwn,
} from "./gamePatches.ts";

/**
 * The sounds as this browser has them: the game's own, but for those that were
 * changed in the editor. Nobody else hears the difference.
 */

const KEY = "sounds";

function read(text: string | null): Patches {
  if (text === null) return GAME_PATCHES;
  try {
    return withOwn(text);
  } catch (err) {
    console.warn("Playing the game's own sounds instead of yours.", err);
    return GAME_PATCHES;
  }
}

export const loadPatches = (): Patches => read(storage.load(KEY));

export const savePatches = (patches: Patches) =>
  storage.save(KEY, formatOwn(patches));

/** Tells of changes made in another tab, so that the game keeps up. */
export function onPatchesChanged(callback: (patches: Patches) => void) {
  window.addEventListener("storage", ({ key, newValue }) => {
    // The key is null when everything is gone.
    if (key === KEY || key === null) callback(read(newValue));
  });
}
