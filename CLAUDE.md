# Legend of Adventure

A procedurally generated MMO in Node/TypeScript, ported from Go, which was
ported from Python. The earlier versions are on the `golang` and `python`
branches. Comments that name a script such as `npc.js` mean the Go version's
NPC scripts: `git show origin/golang:resources/entities/npc.js`.

## Commands

```bash
npm run dev          # server + client bundling in one process, watch mode
npm start            # production (NODE_ENV=production, no esbuild)
npm test             # node:test, runs .ts directly
npm run typecheck    # tsc --noEmit for server and client configs
npm run lint         # oxlint, rules in .oxlintrc.json
npm run format       # prettier --write
npm run build:client # one-off minified client bundle
```

Requires Node >= 26: the server and tests run TypeScript directly via type
stripping. **There is no build step** — `tsc` only typechecks.

## Layout

| Path                                | What                                                           |
| ----------------------------------- | -------------------------------------------------------------- |
| `index.ts`                          | entry point; delegates to `src/server/`                        |
| `src/server/`                       | Koa app, HTTP + WebSocket wiring, dev-mode client bundler      |
| `src/regions.ts`                    | region cache, entity population, 100ms tick, broadcast         |
| `src/terrain.ts`, `src/terrainGen/` | deterministic world generation                                 |
| `src/entities/`                     | entity classes, species, behavior components, pathing          |
| `src/entities/registry.ts`          | what to build for each entity type                             |
| `src/entities/player.ts`            | the player: connection, protocol, movement, portals, death     |
| `src/cheats.ts`                     | slash commands typed into chat                                 |
| `src/shared/`                       | what server and client both use; `messages.ts` is the protocol |
| `src/events.ts`                     | what goes around in a region                                   |
| `src/client/`                       | browser client (canvas), bundled by esbuild to `www/client.js` |
| `src/client/synth/`                 | makes the sounds, from `patches.json`; see `docs/sounds.md`    |
| `test/golden/`                      | terrain snapshots (see below)                                  |
| `test/SMOKE.md`                     | manual checklist to play through in a browser                  |
| `resources/tilesets/`               | tileset data world generation reads at startup                 |
| `docs/`                             | design docs (entity system, protocol), deployment              |
| `Dockerfile`, `docker-compose.yml`  | production image and the service Coolify runs                  |

## Conventions

Beyond what Prettier, oxlint and the compiler enforce:

- **Name tuple members** when a tuple has more than two elements —
  `[x: number, y: number, w: number, h: number]`, not
  `[number, number, number, number]`. Past three or so elements, prefer an
  interface outright. There are legacy offenders (e.g. the 8-element viewport
  state tuple in `src/client/entities.ts`) worth converting when touched.
- **Messages are objects, not strings.** Everything the server and client say
  to each other has a Zod schema in `src/shared/messages.ts`, and so a type.
  Only `src/server/socketConnection.ts` turns them into text and back, and only
  what comes from a client is validated. [docs/protocol.md](docs/protocol.md)
  lists them; keep it up to date, and raise `PROTOCOL_VERSION` with every
  change, which makes open pages reload after the deploy. The client may only
  `import type` from `messages.ts`, or Zod ends up in its bundle.
- Everything is ESM with explicit `.ts` import extensions, and enums are
  `as const` objects (`erasableSyntaxOnly` forbids real enums, which type
  stripping cannot erase).

oxlint enforces the following, and CI fails on any finding:

- `const` by default, `let` only when reassigning, and never `var`.
- No unused variables or imports. Start the name of a parameter that has to be
  there but goes unused with `_`.
- No falling through from one `switch` case into the next.
- Its `correctness` category, which is what it checks by default.

Prefer a fix to a disable comment. Where a finding is wrong, disable it for the
one line and say why:
`// oxlint-disable-next-line <rule> -- <reason>`. A disable comment that is no
longer needed is an error too.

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

The port is complete. Every entity type but the player, who comes in over a
socket, is listed in `src/entities/registry.ts`, and leaving one out does not
compile. `Region.spawn` logs an error and returns null for a type it cannot
build.

**The [TypeScript Rewrite Tracking](https://github.com/users/mattbasta/projects/1) project is the source of truth**
for further work and its status. Check it before picking up new work, and
update the item's status as work lands (`gh project item-list 1 --owner
mattbasta`; needs the `project` token scope). [PLAN.md](PLAN.md) keeps the
phase-by-phase background, but its status is no longer maintained.

**[docs/entity-system.md](docs/entity-system.md) is the entity design**:
components over multiple inheritance, real method overrides over string-keyed
dispatch, pulled perception over broadcast position updates, batched per-tick
event handlers. Read it before touching `src/entities/`.
