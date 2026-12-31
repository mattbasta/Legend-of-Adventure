import type { WebSocket } from "ws";
import { z } from "zod";

import type {
  ClientHandlers,
  SpectatorConnection,
} from "../clientConnection.ts";
import { clientMessage, type ServerMessage } from "../shared/messages.ts";

const json = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: "custom", message: "Not JSON" });
    return z.NEVER;
  }
});

/**
 * How many bytes a client may have waiting for it before we give up on it.
 * That is about twenty levels, or minutes of ordinary play.
 */
const MAX_BACKLOG = 1024 * 1024;

/** One frame off the wire. The only place where a message gets validated. */
const clientFrame = json.pipe(clientMessage);

/** The only place where messages are strings: one client's websocket. */
export class SocketConnection implements SpectatorConnection {
  private readonly ws: WebSocket;
  /** What to say in the next frame, as JSON. */
  private unsent: string[] = [];

  constructor(ws: WebSocket) {
    this.ws = ws;
  }

  /**
   * Whatever is said in one go gets across in one frame: all of what happens in
   * a tick, or everything that a message from a client leads to. That one does
   * not wait for the next tick, or everybody would see each other move late.
   */
  send(message: ServerMessage): void {
    if (!this.unsent.length) {
      queueMicrotask(() => this.flush());
    }
    // Right away, since what the message is about may go on to change.
    this.unsent.push(JSON.stringify(message));
  }

  private flush(): void {
    if (!this.unsent.length) {
      return;
    }
    const frame = `[${this.unsent.join(",")}]`;
    this.unsent = [];
    if (this.ws.bufferedAmount > MAX_BACKLOG) {
      // Not `close`, which would wait in line behind all of that.
      this.ws.terminate();
      return;
    }
    this.ws.send(frame);
  }

  close(code: number, reason: string): void {
    this.flush();
    this.ws.close(code, reason);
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
