import type { z } from "zod";

import type { ClientMessage, ServerMessage } from "./shared/messages.ts";

export interface ClientHandlers {
  message(message: ClientMessage): void;
  /** Something came in that is not a message. There is nothing to do for it. */
  rejected(error: z.ZodError): void;
  close(): void;
}

/**
 * A player's end of the line to whoever is playing it.
 *
 * It deals in messages, already checked. How they get across is its own
 * business, so there need not be a socket: tests have none.
 */
export interface ClientConnection {
  send(message: ServerMessage): void;
  /** Called once, before anything is sent. */
  listen(handlers: ClientHandlers): void;
}

/** The same for a spectator, whom we may have to show out. */
export interface SpectatorConnection extends ClientConnection {
  /** Whatever was sent before still gets across. */
  close(code: number, reason: string): void;
}
