import type { WebSocket } from "ws";
import { z } from "zod";

import type { ClientConnection, ClientHandlers } from "../clientConnection.ts";
import { clientMessage, type ServerMessage } from "../shared/messages.ts";

const json = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: "custom", message: "Not JSON" });
    return z.NEVER;
  }
});

/** One frame off the wire. The only place where a message gets validated. */
const clientFrame = json.pipe(clientMessage);

/** The only place where messages are strings: one player's websocket. */
export class SocketConnection implements ClientConnection {
  private readonly ws: WebSocket;

  constructor(ws: WebSocket) {
    this.ws = ws;
  }

  send(message: ServerMessage): void {
    this.ws.send(JSON.stringify(message));
  }

  listen({ message, rejected, close }: ClientHandlers): void {
    this.ws.on("message", (data: Buffer, isBinary: boolean) => {
      if (isBinary) {
        return;
      }
      const parsed = clientFrame.safeParse(data.toString("utf-8"));
      if (parsed.success) {
        message(parsed.data);
      } else {
        rejected(parsed.error);
      }
    });
    this.ws.on("close", close);
  }
}
