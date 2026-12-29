import { Connection } from "./connection.ts";
import Deferred from "./deferred.ts";
import EventTarget from "./events.ts";

const connectionEvents = new EventTarget<{
  /** The server has greeted us. Its other messages follow. */
  connected: [];
  /**
   * The connection is gone, and the player and world it was about with it:
   * the next one starts over with a new player. Forget everything.
   */
  disconnected: [];
  /** There is no connection; the text says why, for the player to read. */
  waiting: [outage: string];
}>();
const commMessages = new EventTarget<{
  add: [string];
  cha: [string];
  dea: [string];
  ded: [string, string];
  del: [string];
  efc: [string];
  efx: [string];
  epu: [string, string];
  evt: [string, string];
  err: [string];
  flv: [string];
  hea: [string];
  inv: [string];
  lev: [string];
  par: [string];
  pma: [string];
  snd: [string];
}>();

const readyPromise = new Deferred<void>();

// The websocket server shares the HTTP server, so the page's own host is
// always the right endpoint.
const wsProtocol = location.protocol === "https:" ? "wss" : "ws";
const socketUrl = `${wsProtocol}://${location.host}/socket`;

const conn = new Connection({
  open(handlers) {
    const socket = new WebSocket(socketUrl);
    socket.onmessage = (message) => handlers.message(message.data);
    socket.onclose = (event) => handlers.close(event.code);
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
});
conn.open();

function receive(data: string) {
  // The header comes from the server; one nobody listens for is ignored.
  const header = data.slice(0, 3) as any;
  if (data.slice(3, 6) === "evt") {
    const linebreak = data.indexOf("\n");
    const origin = data.slice(7, linebreak);
    commMessages.fire(header, data.slice(linebreak + 1), origin);
  } else {
    commMessages.fire(header, data.slice(3));
  }
}

// Error
commMessages.on("err", (body) => {
  console.error("Server error: " + body);
});

/** Returns whether the message was sent; without a connection it is lost. */
export function send(header: string, body: string): boolean {
  return conn.send(`${header}\n${body}`);
}
export async function register(position: string) {
  send("lev", position);
  return commMessages.waitFor("lev");
}

export const isConnected = () => conn.isConnected();
export const connection = connectionEvents.endpoint();
export const messages = commMessages;
export const ready = readyPromise.promise;
