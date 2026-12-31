import * as fs from "node:fs/promises";
import * as path from "node:path";

import etag from "@koa/etag";
import Router, { type RouterMiddleware } from "@koa/router";
import Koa from "koa";
import conditional from "koa-conditional-get";
import mount from "koa-mount";
import serve from "koa-static";

import { logger } from "../logger.ts";

const WWW = path.join(import.meta.dirname, "../../www");

/** Serves a page, whatever the parameters of its route are. */
const page =
  (file: string): RouterMiddleware =>
  async (ctx) => {
    ctx.type = "html";
    ctx.body = await fs.readFile(path.join(WWW, file), "utf-8");
  };

function createRouter() {
  // By default `/spectate/e1/` and `/SPECTATE/e1` would be routes too.
  const router = new Router({ strict: true, sensitive: true });

  router.get("/", page("index.html"));

  // Whether there is such a player, the page finds out itself.
  router.get("/spectate/:eid", page("spectate.html"));

  router.get("/editor/sounds", page("soundEditor.html"));

  // Which recordings of sounds there are. The client makes the other sounds itself.
  router.get("/sounds.json", async (ctx) => {
    ctx.body = await fs.readdir(path.join(WWW, "sounds"));
  });

  router.get("/static{/{*file}}", mount("/static", serve(WWW)));

  return router;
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

  // Answers 304 to a browser that has the current version already.
  app.use(conditional());
  app.use(etag());

  const router = createRouter();
  app.use(router.routes());
  // Answers 405 to methods that a route is not for, and OPTIONS.
  app.use(router.allowedMethods());

  return app;
}
