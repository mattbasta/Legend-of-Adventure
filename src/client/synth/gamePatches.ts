import { SOUND_NAMES, type SoundName } from "../soundTable.ts";
import { formatPatches, type Patch, parsePatches } from "./patch.ts";
import json from "./patches.json" with { type: "json" };

export type Patches = Record<SoundName, Patch>;

// The annotation is what notices a sound without a patch.
const file: Record<SoundName, unknown> = json;

/** The game's own sounds. */
export const GAME_PATCHES = parsePatches(file, SOUND_NAMES) as Patches;

/** Whether a sound is no longer the game's own. */
export const isChanged = (patches: Patches, name: SoundName): boolean =>
  JSON.stringify(patches[name]) !== JSON.stringify(GAME_PATCHES[name]);

/** Reads somebody's own sounds, over the game's. Throws if they are no good. */
export const withOwn = (text: string): Patches => ({
  ...GAME_PATCHES,
  ...parsePatches(JSON.parse(text), SOUND_NAMES),
});

/**
 * Only what differs from the game, so that the rest keeps up with it, or null if
 * nothing does.
 */
export function formatOwn(patches: Patches): string | null {
  const own = SOUND_NAMES.filter((name) => isChanged(patches, name));
  if (!own.length) return null;
  return formatPatches(
    Object.fromEntries(own.map((name) => [name, patches[name]])),
  );
}
