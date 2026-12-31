import { z } from "zod";

import type {
  ClientHandlers,
  SpectatorConnection,
} from "../../src/clientConnection.ts";
import type {
  ClientMessage,
  OfType,
  ServerMessage,
} from "../../src/shared/messages.ts";

/**
 * Whoever is at the other end of a player's or a spectator's connection,
 * without a socket in between: it reads what the server sends, and says what a
 * client would.
 */
export class FakeClient implements SpectatorConnection {
  /** Everything the server has sent, oldest first. */
  readonly messages: ServerMessage[] = [];
  /** How the server closed the connection, if it did. */
  closed: { code: number; reason: string } | null = null;
  private handlers: ClientHandlers | null = null;

  send(message: ServerMessage): void {
    this.messages.push(message);
  }

  listen(handlers: ClientHandlers): void {
    this.handlers = handlers;
  }

  close(code: number, reason: string): void {
    this.closed ??= { code, reason };
  }

  // ----- the client's side ------------------------------------------------

  readonly say = (message: ClientMessage): void =>
    this.handlers!.message(message);

  /** Says something out loud, or a slash command. */
  readonly chat = (text: string): void => this.say({ type: "chat", text });

  /** Walks there, facing down, the way the client reports it. */
  readonly goTo = (x: number, y: number): void =>
    this.say({ type: "move", x, y, velocity: [0, 0], direction: [0, 1] });

  /** Says something that is not a message. */
  readonly babble = (): void => this.handlers!.rejected(new z.ZodError([]));

  readonly leave = (): void => this.handlers!.close();

  readonly forget = (): void => {
    this.messages.length = 0;
  };

  readonly ofType = <T extends ServerMessage["type"]>(
    type: T,
  ): Array<OfType<ServerMessage, T>> =>
    this.messages.filter(
      (message): message is OfType<ServerMessage, T> => message.type === type,
    );

  /** What sort of messages came, in order, without the immediate repeats. */
  readonly order = (): Array<ServerMessage["type"]> =>
    this.messages
      .map(({ type }) => type)
      .filter((type, i, all) => type !== all[i - 1]);
}
