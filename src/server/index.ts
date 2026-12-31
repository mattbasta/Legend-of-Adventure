import * as http from "node:http";
import { setTimeout as delay } from "node:timers/promises";

import type { WebSocket } from "ws";
import { WebSocketServer } from "ws";

import { logger } from "../logger.ts";
import { Player } from "../entities/player.ts";
import { disposeAllRegions, findEntity } from "../regions.ts";
import { CloseCode } from "../shared/closeCodes.ts";
import { Spectator } from "../spectator.ts";
import { createApp } from "./app.ts";
import { SocketConnection } from "./socketConnection.ts";

const PORT = Number(process.env["PORT"]) || 8080;
const isProduction = process.env["NODE_ENV"] === "production";

/**
 * A limit from the environment. Zero is one too: it lets nobody in. Without a
 * number we go by the default.
 */
export const limitFrom = (value: string | undefined): number => {
  const limit = Number(value);
  return value?.trim() && limit >= 0 ? limit : 256;
};

/** Connections past this are refused. Overridable for tests. */
const MAX_CONNECTED_PLAYERS = limitFrom(process.env["MAX_CONNECTED_PLAYERS"]);

/**
 * The same for spectators. They have places of their own, so that they never
 * take a player's, and as many, since each costs about what a player does.
 */
const MAX_SPECTATORS = limitFrom(process.env["MAX_SPECTATORS"]);

/** Where the page at `/spectate/EID` connects to. */
const SPECTATE_PATH = /^\/socket\/spectate\/([^/]+)$/;

/**
 * The most bytes a client may send at once; it gets disconnected for more. The
 * default is 100 MB, which takes long enough to parse to freeze the game. The
 * longest thing a client has to say is chat, which `www/index.html` limits.
 */
const MAX_MESSAGE_BYTES = 16 * 1024;

/** How often to ping clients to find half-open sockets. */
const HEARTBEAT_INTERVAL = 30_000;

/** How long a shutdown waits for clients to acknowledge before terminating. */
const SHUTDOWN_GRACE_MS = 2_000;

export interface ServerOptions {
  port?: number;
  maxPlayers?: number;
  maxSpectators?: number;
  /** Rebuild the client bundle on change. Defaults to on outside production. */
  bundleClient?: boolean;
}

export interface ServerHandle {
  server: http.Server;
  port: number;
  shutdown(reason: string): Promise<void>;
}

export async function startServer(
  options: ServerOptions = {},
): Promise<ServerHandle> {
  const port = options.port ?? PORT;
  const maxPlayers = options.maxPlayers ?? MAX_CONNECTED_PLAYERS;
  const maxSpectators = options.maxSpectators ?? MAX_SPECTATORS;
  const bundleClient = options.bundleClient ?? !isProduction;

  const bundler = bundleClient
    ? await (await import("./clientBundler.ts")).watchClientBundle()
    : null;

  const app = createApp();
  const server = http.createServer(app.callback());
  const socketOptions = {
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    // One message at a time, so that all that one leads to is sent before the
    // next. Otherwise a burst of them piles up in memory, for every spectator.
    allowSynchronousEvents: false,
  };
  // One for each kind of client, so that each counts its own.
  const players = new WebSocketServer(socketOptions);
  const spectators = new WebSocketServer(socketOptions);
  const connected = () => players.clients.size + spectators.clients.size;

  // A client that vanishes without sending a close frame leaves a half-open
  // socket that `ws` never reports. Ping every interval and drop anything
  // that missed the previous round trip.
  const responsive = new WeakSet<WebSocket>();

  /** Returns whether there is room for it. If not, it has been told. */
  const admit = (ws: WebSocket, kind: string, count: number, limit: number) => {
    // First, since without a listener a bad frame would take the server down,
    // and those we refuse can send one too.
    ws.on("error", (err) => logger.warn({ err }, "websocket error"));

    if (count > limit) {
      logger.warn(
        { kind, connected: count, limit },
        "refusing connection: server full",
      );
      // 1013 "Try Again Later".
      ws.close(1013, "Server full");
      return false;
    }

    responsive.add(ws);
    ws.on("pong", () => responsive.add(ws));

    logger.info({ kind, connected: count }, "websocket connected");
    return true;
  };

  server.on("upgrade", (request, socket, head) => {
    const [path = ""] = (request.url ?? "").split("?");
    if (path === "/socket") {
      players.handleUpgrade(request, socket, head, (ws) => {
        if (admit(ws, "player", players.clients.size, maxPlayers)) {
          new Player(new SocketConnection(ws));
        }
      });
      return;
    }

    const eid = SPECTATE_PATH.exec(path)?.[1];
    if (eid !== undefined) {
      spectators.handleUpgrade(request, socket, head, (ws) => {
        // Not those that are on their way out, which can take a while.
        const watching = [...spectators.clients].filter(
          ({ readyState }) => readyState === ws.OPEN,
        );
        // Whoever asks for nobody is let in regardless, to be told so and shown
        // out. The page would keep trying if it heard that we are full, or if
        // we refused to shake hands: browsers do not say why that failed.
        const isPlayer = findEntity(eid) instanceof Player;
        const limit = isPlayer ? maxSpectators : Infinity;
        if (admit(ws, "spectator", watching.length, limit)) {
          new Spectator(new SocketConnection(ws), eid);
        }
      });
      return;
    }

    // Nobody else listens to this socket, so an error on it would be fatal.
    socket.on("error", () => socket.destroy());
    // Nor does anything else let go of it if the client holds on to its end.
    socket.once("finish", () => socket.destroy());
    socket.end(
      "HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    );
  });

  const heartbeat = setInterval(() => {
    for (const ws of [...players.clients, ...spectators.clients]) {
      if (!responsive.has(ws)) {
        logger.info("terminating unresponsive websocket");
        ws.terminate();
        continue;
      }
      responsive.delete(ws);
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL);
  // The heartbeat must never be the reason the process stays alive.
  heartbeat.unref();

  await new Promise<void>((resolve) => {
    server.listen(port, () => resolve());
  });

  const address = server.address();
  const boundPort =
    typeof address === "object" && address ? address.port : port;
  logger.info({ port: boundPort }, "server listening");

  let shuttingDown: Promise<void> | null = null;

  const shutdown = (reason: string) => {
    shuttingDown ??= (async () => {
      logger.info({ reason, connected: connected() }, "shutting down");

      clearInterval(heartbeat);
      server.close();
      server.closeIdleConnections();

      // 1001 "Going Away" tells clients the disconnect was deliberate, so
      // they can distinguish a restart from a network failure.
      for (const ws of players.clients) {
        ws.close(1001, "Server shutting down");
      }
      // Whoever they are watching will not be there after a restart.
      for (const ws of spectators.clients) {
        ws.close(CloseCode.playerLeft, "The server is restarting.");
      }

      const deadline = Date.now() + SHUTDOWN_GRACE_MS;
      while (connected() > 0 && Date.now() < deadline) {
        await delay(25);
      }
      for (const ws of [...players.clients, ...spectators.clients]) {
        ws.terminate();
      }

      players.close();
      spectators.close();
      server.closeAllConnections();
      // Region tick intervals would otherwise keep the event loop alive.
      disposeAllRegions();
      await bundler?.dispose();

      logger.info("shutdown complete");
    })();
    return shuttingDown;
  };

  return { server, port: boundPort, shutdown };
}
