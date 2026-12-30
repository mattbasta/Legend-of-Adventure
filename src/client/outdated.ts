import { PROTOCOL_VERSION } from "../shared/protocolVersion.ts";

const RELOADED_FOR = "reloadedForProtocol";

export type Verdict = "current" | "reload" | "stuck";

/**
 * Whether this page can talk to a server that speaks `version`, and if not,
 * whether reloading it might help. It does so once for each version: if that
 * got us the same old page again, another time will not do any better.
 *
 * `storage` has to outlive the page. This is separate from comm.ts, which opens
 * the websocket on import, so that it can be tested without a browser.
 */
export function judge(
  version: number,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): Verdict {
  if (version === PROTOCOL_VERSION) {
    storage.removeItem(RELOADED_FOR);
    return "current";
  }
  if (storage.getItem(RELOADED_FOR) === String(version)) return "stuck";
  storage.setItem(RELOADED_FOR, String(version));
  return "reload";
}
