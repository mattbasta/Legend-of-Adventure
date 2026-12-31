import { PROTOCOL_VERSION } from "../shared/protocolVersion.ts";

const RELOADED_FOR = "reloadedForProtocol";

export type Verdict = "current" | "reload" | "stuck";

/**
 * Whether this page can talk to a server that speaks `version`, and if not,
 * whether reloading it might help. It does so once for each version: if that
 * got us the same old page again, another time will not do any better.
 *
 * `getStorage` has to get one that outlives the page. In a browser that blocks
 * site data even asking for it throws. We cannot tell then whether we have
 * reloaded before, so we do not: it might never end.
 *
 * This is separate from comm.ts, which opens the websocket on import, so that
 * it can be tested without a browser.
 */
export function judge(
  version: number,
  getStorage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
): Verdict {
  const isCurrent = version === PROTOCOL_VERSION;
  try {
    const storage = getStorage();
    if (isCurrent) {
      storage.removeItem(RELOADED_FOR);
      return "current";
    }
    if (storage.getItem(RELOADED_FOR) === String(version)) return "stuck";
    storage.setItem(RELOADED_FOR, String(version));
    return "reload";
  } catch {
    return isCurrent ? "current" : "stuck";
  }
}
