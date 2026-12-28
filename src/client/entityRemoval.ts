/** The registry key of the player's own avatar. */
export const LOCAL_EID = "local";

/**
 * Removes `eid` from the entity registry, returning the removed entity along
 * with the eid the camera should follow from now on.
 *
 * Removing an entity that isn't there is a no-op: a death is announced with
 * `ded` and then again with the `del` for leaving the region. The local
 * avatar is never removed, because the camera, input, chat, and sound all
 * assume that it exists.
 *
 * This is separate from entities.ts, which opens the websocket on import, so
 * that it can be tested without a browser.
 */
export function removeEntity<T>(
  registry: Record<string, T>,
  eid: string,
  follow: string,
): { removed: T | null; follow: string } {
  if (eid === LOCAL_EID) {
    console.warn("Ignoring the server's request to delete the local player");
    return { removed: null, follow };
  }
  if (!Object.hasOwn(registry, eid)) {
    return { removed: null, follow };
  }

  const removed = registry[eid]!;
  delete registry[eid];
  return { removed, follow: follow === eid ? LOCAL_EID : follow };
}
