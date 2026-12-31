import * as fs from "node:fs/promises";
import * as path from "node:path";

import Koa from "koa";
import mount from "koa-mount";
import serve from "koa-static";

import { logger } from "../logger.ts";

const WWW = path.join(import.meta.dirname, "../../www");

/** Which page to serve. Whether there is such a player, it finds out itself. */
function pageAt(urlPath: string): string | null {
  if (urlPath === "/") {
    return "index.html";
  }
  if (urlPath === "/editor/sounds") {
    return "soundEditor.html";
  }
  return /^\/spectate\/[^/]+$/.test(urlPath) ? "spectate.html" : null;
}

export function createApp() {
  const app = new Koa();

  app.use(async (ctx, next) => {
    const start = Date.now();
    await next();
    logger.debug(
      {
        method: ctx.method,
        path: ctx.path,
        status: ctx.status,
        ms: Date.now() - start,
      },
      "request",
    );
  });

  app.use(async (ctx, next) => {
    const page = pageAt(ctx.path);
    if (page) {
      ctx.type = "html";
      ctx.body = await fs.readFile(path.join(WWW, page), "utf-8");
      return;
    }
    await next();
  });

  // Which recordings of sounds there are. The client makes the other sounds itself.
  app.use(async (ctx, next) => {
    if (ctx.path === "/sounds.json") {
      ctx.body = await fs.readdir(path.join(WWW, "sounds"));
      return;
    }
    await next();
  });

  app.use(mount("/static", serve(WWW)));

  return app;
}
