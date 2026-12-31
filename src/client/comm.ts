import type { ClientMessage, ServerMessage } from "../shared/messages.ts";
import { Connection } from "./connection.ts";
import Deferred from "./deferred.ts";
import EventTarget from "./events.ts";
import { judge } from "./outdated.ts";
import { socketPath } from "./socketPath.ts";

const connectionEvents = new EventTarget<{
  /** The server has greeted us. Its other messages follow. */
  connected: [];
  /** Something has come in, and is about to be handled. */
  receiving: [];
  /**
   * The connection is gone, and the player and world it was about with it:
   * the next one starts over with a new player. Forget everything.
   */
  disconnected: [];
  /** There is no connection; the text says why, for the player to read. */
  waiting: [outage: string];
  /** There will be no other connection; the text says why, for the user. */
  ended: [reason: string];
  /** The server has moved on, and reloading did not or might not help. */
  outdated: [];
}>();
/** What the server says, by the type of the message. */
const commMessages = new EventTarget<{
  [M in ServerMessage as M["type"]]: [message: M];
}>();

const readyPromise = new Deferred<void>();

// The websocket server shares the HTTP server, so the page's own host is
// always the right endpoint.
const wsProtocol = location.protocol === "https:" ? "wss" : "ws";
const socketUrl = `${wsProtocol}://${location.host}${socketPath(location.pathname)}`;

const conn = new Connection({
  open(handlers) {
    const socket = new WebSocket(socketUrl);
    socket.onmessage = (message) => handlers.message(message.data);
    socket.onclose = (event) => handlers.close(event.code, event.reason);
    return {
      isOpen: () => socket.readyState === WebSocket.OPEN,
      send: (data) => socket.send(data),
    };
  },
  schedule: (callback, ms) => setTimeout(callback, ms),
  random: Math.random,

  onConnected() {
    connectionEvents.fire("connected");
    readyPromise.resolve();
  },
  onMessage: receive,
  onDisconnected: () => connectionEvents.fire("disconnected"),
  onWaiting: (outage) => connectionEvents.fire("waiting", outage),
  onEnded: (reason) => connectionEvents.fire("ended", reason),
});
conn.open();

/** Whether we and the server cannot make sense of each other. */
let outdated = false;

function receive(data: string) {
  connectionEvents.fire("receiving");
  // The server is ours, so its messages are not checked.
  for (const message of JSON.parse(data) as ServerMessage[]) {
    if (message.type === "hello") checkVersion(message.version);
    if (outdated) return;
    try {
      // The type and the message do belong together, but TypeScript cannot tell.
      commMessages.fire(message.type, message as never);
    } catch (error) {
      // The rest of them have nothing to do with it.
      reportError(error);
    }
  }
}

function checkVersion(version: number) {
  const verdict = judge(version, () => sessionStorage);
  outdated = verdict !== "current";
  if (verdict === "reload") location.reload();
  if (verdict === "stuck") connectionEvents.fire("outdated");
}

/** Returns whether the message was sent; without a connection it is lost. */
export function send(message: ClientMessage): boolean {
  return conn.send(JSON.stringify(message));
}

export const isConnected = () => conn.isConnected();
export const connection = connectionEvents.endpoint();
export const messages = commMessages;
export const ready = readyPromise.promise;
