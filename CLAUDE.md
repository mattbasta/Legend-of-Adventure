# Legend of Adventure

A procedurally generated MMO. Originally Python, then Go (with NPC AI running
as JavaScript inside an otto VM), now being finished as a Node/TypeScript
port. `legacy/` holds the Go source as porting reference; `resources/entities/`
holds the otto-era behavior scripts, likewise reference-only.

## Commands

```bash
npm run dev          # server + client bundling in one process, watch mode
npm start            # production (NODE_ENV=production, no esbuild)
npm test             # node:test, runs .ts directly
npm run typecheck    # tsc --noEmit for server and client configs
npm run format       # prettier --write
npm run build:client # one-off minified client bundle
```

Requires Node >= 26: the server and tests run TypeScript directly via type
stripping. **There is no build step** — `tsc` only typechecks.

## Layout

| Path                                   | What                                                           |
| -------------------------------------- | -------------------------------------------------------------- |
| `index.ts`                             | entry point; delegates to `src/server/`                        |
| `src/server/`                          | Koa app, HTTP + WebSocket wiring, dev-mode client bundler      |
| `src/player.ts`                        | player entity: connection, protocol, movement, portals         |
| `src/regions.ts`                       | region cache, entity population, 100ms tick, broadcast         |
| `src/terrain.ts`, `src/terrainGen/`    | deterministic world generation                                 |
| `src/entities/`                        | entity classes, species, behavior components, pathing          |
| `src/cheats.ts`                        | slash commands typed into chat                                 |
| `src/events.ts`, `src/eventParsing.ts` | wire protocol types and parsers                                |
| `src/client/`                          | browser client (canvas), bundled by esbuild to `www/client.js` |
| `test/golden/`                         | terrain snapshots (see below)                                  |
| `docs/`                                | design docs (entity system), deployment                        |
| `Dockerfile`, `docker-compose.yml`     | production image and the service Coolify runs                  |

## Conventions

Beyond what Prettier and the compiler enforce:

- **No `var`.** Use `const` by default and `let` only when reassigning. Much
  of `src/client/` still uses `var` from its AMD-era origins; convert
  opportunistically when touching a function, and don't add new ones.
- **Name tuple members** when a tuple has more than two elements —
  `[x: number, y: number, w: number, h: number]`, not
  `[number, number, number, number]`. Past three or so elements, prefer an
  interface outright. There are legacy offenders (e.g. the 8-element viewport
  state tuple in `src/client/entities.ts`) worth converting when touched.
- **Type the wire, don't hand-parse it.** Event bodies have template literal
  types in `src/events.ts` so malformed sends fail to compile, and Zod
  schemas in `src/eventParsing.ts` / `src/protocol.ts` turn inbound strings
  into structured data. Add a schema rather than another `split`/`parseFloat`
  pair.
- Everything is ESM with explicit `.ts` import extensions, and enums are
  `as const` objects (`erasableSyntaxOnly` forbids real enums, which type
  stripping cannot erase).

Not yet enforced automatically — ESLint (with `no-var` / `prefer-const`) is a
planned addition.

## Deployment

**Pushing to `master` deploys to production** (Coolify on Daddy, at
https://loa.daddy.mattbasta.com). A deploy disconnects every player and resets
in-memory state. Details are in [docs/deployment.md](docs/deployment.md).

Nobody depends on the live game yet, so a deploy costs nothing: don't hold a
push back for the players' sake or because other work is still unfinished.

A new file the server reads at runtime has to be copied into the image: the
`Dockerfile` copies `src/`, `www/` and `resources/tilesets/` only.

## Terrain golden masters

World generation is deterministic (seeded by region coordinates), so
`test/golden/*.json` snapshots pin the output of six representative regions.
Any change to generation shows up as a failing test.

If a diff is intentional, regenerate and **review the diff before committing**:

```bash
UPDATE_GOLDEN=1 npm test
```

## Porting status

Done: terrain generation, regions, player, inventory, items/chests/pots, the
wire protocol, the client, slash commands, combat, A* pathing, and the sheep,
wolf and zombie.

Remaining: the town species (soldier, child, bully, homely, trader) and the
death waker; moving the player onto the new entity tree. A species goes live
when it is listed in `src/entities/registry.ts`; until then it still spawns, as
an inert placeholder — see `Region.spawn`.

**The [TypeScript Rewrite Tracking](https://github.com/users/mattbasta/projects/1) project is the source of truth**
for remaining work and its status. Check it before picking up new work, and
update the item's status as work lands (`gh project item-list 1 --owner
mattbasta`; needs the `project` token scope). [PLAN.md](PLAN.md) keeps the
phase-by-phase background, but its status is no longer maintained.

**[docs/entity-system.md](docs/entity-system.md) is the entity design**:
components over multiple inheritance, real method overrides over string-keyed
dispatch, pulled perception over broadcast position updates, batched per-tick
event handlers. Read it before touching `src/entities/`. The hook-chain
framework it replaced is gone; only the player (`src/player.ts`) and the
placeholders (`src/entity.ts`) are still on the older `BaseEntity.ts` classes.
