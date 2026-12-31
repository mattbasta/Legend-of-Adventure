import type { ServerMessage } from "./shared/messages.ts";

/**
 * Somebody who sees what a player sees, by way of `Player.watch`.
 *
 * It is told in the messages that clients understand, and like a client it
 * knows the player as `LOCAL_EID`. A client is not told what its player does,
 * having decided that itself; a viewer is.
 */
export interface Viewer {
  /**
   * Comes in the middle of whatever is going on, so take note and act later.
   * Anything thrown ends up with whoever caused the message.
   */
  see(message: ServerMessage): void;
  /** The player is gone for good, and there will be nothing more to see. */
  playerLeft(): void;
}
