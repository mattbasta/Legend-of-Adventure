import { once } from "node:events";
import * as http from "node:http";
import { connect as connectTcp, type Socket } from "node:net";
import { text } from "node:stream/consumers";
import { after, before, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import * as assert from "assert";

import { WebSocket } from "ws";

import { Player } from "../src/entities/player.ts";
import { getRegion } from "../src/regions.ts";
import {
  limitFrom,
  startServer,
  type ServerHandle,
} from "../src/server/index.ts";
import { CloseCode } from "../src/shared/closeCodes.ts";

async function withServer(
  maxPlayers: number,
  body: (url: string, shutdown: () => Promise<void>) => Promise<void>,
) {
  const handle = await startServer({
    port: 0,
    maxPlayers,
    bundleClient: false,
  });
  let shutdownCalled = false;
  const shutdown = async () => {
    shutdownCalled = true;
    await handle.shutdown("test");
  };
  try {
    await body(`ws://localhost:${handle.port}/socket`, shutdown);
  } finally {
    if (!shutdownCalled) {
      await handle.shutdown("test cleanup");
    }
  }
}

/** A player that is connected, and where to go to watch it. */
async function connectPlayer(url: string) {
  const player = await connect(url);
  const { entities } = getRegion("overworld", "field", 0, 0)!;
  const { eid } = [...entities].findLast((e) => e instanceof Player)!;
  return { player, spectateUrl: `${url}/spectate/${eid}` };
}

const connect = async (url: string) => {
  const ws = new WebSocket(url);
  await once(ws, "open");
  return ws;
};

describe("HTTP routes", () => {
  let handle: ServerHandle;
  before(async () => {
    handle = await startServer({ port: 0, bundleClient: false });
  });
  after(() => handle.shutdown("test"));

  /** Not `fetch`, which asks caches not to answer when we ask for a 304. */
  const ask = async (
    method: string,
    path: string,
    headers: http.OutgoingHttpHeaders = {},
  ) => {
    const { port } = handle;
    const request = http.request({ port, method, path, headers }).end();
    const [response] = (await once(request, "response")) as [
      http.IncomingMessage,
    ];
    return {
      status: response.statusCode,
      headers: response.headers,
      body: await text(response),
    };
  };

  const ROUTES = [
    ["/", "text/html; charset=utf-8", /client\.js/],
    ["/spectate/e1", "text/html; charset=utf-8", /spectate\.js/],
    ["/editor/sounds", "text/html; charset=utf-8", /soundEditor\.js/],
    ["/sounds.json", "application/json; charset=utf-8", /"bleat\.mp3"/],
    ["/static/style.css", "text/css; charset=utf-8", /canvas/],
    ["/static/sounds/bleat.mp3", "audio/mpeg", /./],
  ] as const;

  for (const [path, type, content] of ROUTES) {
    it(`serves ${path}`, async () => {
      const got = await ask("GET", path);
      assert.strictEqual(got.status, 200);
      assert.strictEqual(got.headers["content-type"], type);
      assert.match(got.body, content);

      const head = await ask("HEAD", path);
      assert.strictEqual(head.status, 200);
      assert.strictEqual(
        head.headers["content-length"],
        got.headers["content-length"],
      );
      assert.strictEqual(head.body, "");
    });

    it(`sends ${path} again only once it has changed`, async () => {
      const { etag } = (await ask("GET", path)).headers;
      assert.ok(etag);
      const same = await ask("GET", path, { "If-None-Match": etag });
      assert.strictEqual(same.status, 304);
      assert.strictEqual(same.body, "");
      const other = await ask("GET", path, { "If-None-Match": '"other"' });
      assert.strictEqual(other.status, 200);
    });

    it(`lets nobody write to ${path}`, async () => {
      for (const method of ["POST", "PUT", "DELETE"]) {
        const { status, headers } = await ask(method, path);
        assert.strictEqual(status, 405, method);
        assert.strictEqual(headers.allow, "HEAD, GET");
      }
      const options = await ask("OPTIONS", path);
      assert.strictEqual(options.status, 200);
      assert.strictEqual(options.headers.allow, "HEAD, GET");
    });
  }

  it("goes by the ETag of a file, not by which is newer", async () => {
    // As after going back to an older version of the game.
    const { status } = await ask("GET", "/static/style.css", {
      "If-None-Match": '"newer"',
      "If-Modified-Since": new Date(Date.now() + 60_000).toUTCString(),
    });
    assert.strictEqual(status, 200);
  });

  it("has nothing anywhere else", async () => {
    for (const path of [
      "/nope",
      "/index.html",
      "/editor",
      "/editor/sounds/",
      "/spectate",
      "/spectate/",
      "/spectate/e1/",
      "/spectate/e1/e2",
      "/SPECTATE/e1",
      "/sounds.json/",
      "/static/nope",
      "/staticx",
      // Only for WebSockets.
      "/socket",
    ]) {
      assert.strictEqual((await ask("GET", path)).status, 404, path);
    }
    assert.strictEqual((await ask("POST", "/nope")).status, 404);
  });

  it("serves no files from outside of www", async () => {
    for (const path of ["/static/../package.json", "/static/..%2findex.ts"]) {
      assert.strictEqual((await ask("GET", path)).status, 403, path);
    }
  });
});

describe("server lifecycle", () => {
  it("refuses connections past the player limit", async () => {
    await withServer(2, async (url) => {
      const first = await connect(url);
      const second = await connect(url);

      const overflow = new WebSocket(url);
      const [code] = (await once(overflow, "close")) as [number, Buffer];
      // 1013 "Try Again Later".
      assert.strictEqual(code, 1013);

      // The connections already established are unaffected.
      assert.strictEqual(first.readyState, WebSocket.OPEN);
      assert.strictEqual(second.readyState, WebSocket.OPEN);
    });
  });

  it("disconnects a client that sends too much at once", async () => {
    await withServer(2, async (url) => {
      const other = await connect(url);
      const client = await connect(url);

      // As long as chat gets, with characters that take the most bytes.
      const text = "\u0001".repeat(2000);
      client.send(JSON.stringify({ type: "chat", text }));
      client.ping();
      await once(client, "pong");

      client.send("x".repeat(17 * 1024));
      const [code] = (await once(client, "close")) as [number, Buffer];
      // 1009 "Message Too Big".
      assert.strictEqual(code, 1009);
      assert.strictEqual(other.readyState, WebSocket.OPEN);
    });
  });

  it("survives a bad frame from a client it refused", async () => {
    await withServer(1, async (url) => {
      const player = await connect(url);

      const overflow = new WebSocket(url);
      overflow.on("open", () => overflow.send("x".repeat(17 * 1024)));
      await once(overflow, "close");

      player.ping();
      await once(player, "pong");
    });
  });

  it("closes live connections with 'going away' on shutdown", async () => {
    await withServer(10, async (url, shutdown) => {
      const client = await connect(url);
      const closed = once(client, "close");

      await shutdown();

      const [code] = (await closed) as [number, Buffer];
      // 1001 "Going Away" - a deliberate disconnect, not a network failure.
      assert.strictEqual(code, 1001);
    });
  });

  it("counts players and spectators separately", async () => {
    const handle = await startServer({
      port: 0,
      maxPlayers: 2,
      maxSpectators: 1,
      bundleClient: false,
    });
    try {
      const url = `ws://localhost:${handle.port}/socket`;
      const { player, spectateUrl } = await connectPlayer(url);
      const spectator = await connect(spectateUrl);

      const overflow = new WebSocket(spectateUrl);
      const [code] = (await once(overflow, "close")) as [number, Buffer];
      assert.strictEqual(code, 1013);

      const second = await connect(url);
      second.ping();
      await once(second, "pong");
      assert.strictEqual(player.readyState, WebSocket.OPEN);
      assert.strictEqual(spectator.readyState, WebSocket.OPEN);
    } finally {
      await handle.shutdown("test");
    }
  });

  it("shows out a spectator who speaks, is too loud, or watches nobody", async () => {
    await withServer(2, async (url) => {
      const { player, spectateUrl } = await connectPlayer(url);
      const bystander = await connect(spectateUrl);

      const closing = async (address: string, frame?: string) => {
        const spectator = new WebSocket(address);
        if (frame) {
          spectator.on("open", () => spectator.send(frame));
        }
        const [code, reason] = (await once(spectator, "close")) as [
          number,
          Buffer,
        ];
        return [code, reason.length > 0];
      };
      const { noSuchPlayer, notAllowed } = CloseCode;
      const chat = '{"type":"chat","text":"/hea 0"}';
      assert.deepStrictEqual(await closing(spectateUrl, chat), [
        notAllowed,
        true,
      ]);
      const loud = "x".repeat(17 * 1024);
      assert.deepStrictEqual(await closing(spectateUrl, loud), [1009, false]);
      for (const eid of ["nobody", "%", "constructor", "x".repeat(2000)]) {
        assert.deepStrictEqual(
          await closing(`${url}/spectate/${eid}`),
          [noSuchPlayer, true],
          eid,
        );
      }

      assert.strictEqual(player.readyState, WebSocket.OPEN);
      assert.strictEqual(bystander.readyState, WebSocket.OPEN);
    });
  });

  it("has sockets nowhere else, and survives being asked", async () => {
    await withServer(2, async (url) => {
      const player = await connect(url);
      for (const path of ["s", "/spectate", "/spectate/", "/spectate/e1/e2"]) {
        const lost = new WebSocket(url + path);
        const [error] = (await once(lost, "error")) as [Error];
        assert.match(error.message, /404/);
      }
      player.ping();
      await once(player, "pong");
    });
  });

  it("lets go of whoever it refuses, even if they hold on", async () => {
    const handle = await startServer({ port: 0, bundleClient: false });
    const client = connectTcp({ port: handle.port, allowHalfOpen: true });
    try {
      client.write(
        "GET /nope HTTP/1.1\r\nHost: localhost\r\n" +
          "Connection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
      );
      const [answer] = (await once(client, "data")) as [Buffer];
      assert.match(answer.toString(), /^HTTP\/1\.1 404 /);
      const deadline = Date.now() + 2_000;
      const count = () =>
        new Promise((resolve) =>
          handle.server.getConnections((_error, open) => resolve(open)),
        );
      while ((await count()) !== 0) {
        assert.ok(Date.now() < deadline, "still holding on");
        await delay(10);
      }
    } finally {
      client.destroy();
      await handle.shutdown("test");
    }
  });

  it("tells a spectator of nobody so, however full it is", async () => {
    const handle = await startServer({
      port: 0,
      maxSpectators: 0,
      bundleClient: false,
    });
    try {
      const url = `ws://localhost:${handle.port}/socket`;
      const { spectateUrl } = await connectPlayer(url);
      for (const [address, expected] of [
        [spectateUrl, 1013],
        [`${url}/spectate/nobody`, CloseCode.noSuchPlayer],
      ] as const) {
        const [code] = (await once(new WebSocket(address), "close")) as [
          number,
          Buffer,
        ];
        assert.strictEqual(code, expected);
      }
    } finally {
      await handle.shutdown("test");
    }
  });

  it("sends what one message leads to before it handles the next", async () => {
    await withServer(2, async (url) => {
      const { player, spectateUrl } = await connectPlayer(url);
      const spectator = await connect(spectateUrl);
      const frames: string[] = [];
      spectator.on("message", (frame: Buffer) => frames.push(frame.toString()));
      spectator.ping();
      await once(spectator, "pong");
      frames.length = 0;

      // Both in one packet, as a burst would be.
      const socket = (player as unknown as { _socket: Socket })._socket;
      socket.cork();
      player.send('{"type":"chat","text":"one"}');
      player.send('{"type":"chat","text":"two"}');
      socket.uncork();
      while (!frames.some((frame) => frame.includes('"two"'))) {
        await once(spectator, "message");
      }
      assert.ok(
        !frames.some((f) => f.includes('"one"') && f.includes('"two"')),
      );
    });
  });

  it("takes zero for a limit, and nonsense for none given", () => {
    assert.strictEqual(limitFrom("0"), 0);
    assert.strictEqual(limitFrom("12"), 12);
    for (const value of [undefined, "", " ", "many", "-1"]) {
      assert.strictEqual(limitFrom(value), 256, value);
    }
  });

  it("tells spectators not to come back after a restart", async () => {
    await withServer(2, async (url, shutdown) => {
      const { spectateUrl } = await connectPlayer(url);
      const closed = once(await connect(spectateUrl), "close");
      await shutdown();
      const [code, reason] = (await closed) as [number, Buffer];
      assert.strictEqual(code, CloseCode.playerLeft);
      // Not merely because the player it watched got disconnected.
      assert.match(reason.toString(), /restarting/);
    });
  });

  it("stops listening once shut down", async () => {
    const handle = await startServer({ port: 0, bundleClient: false });
    const { port } = handle;
    await handle.shutdown("test");

    await assert.rejects(() => fetch(`http://localhost:${port}/`));
  });
});
