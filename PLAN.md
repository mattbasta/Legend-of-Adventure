# Modernization and port plan

> **Status is tracked in the [TypeScript Rewrite Tracking](https://github.com/users/mattbasta/projects/1)
> project.** This file is kept for background and is not updated as work
> lands.

## Context

A procedurally generated MMO, first in Python, then in Go with NPC AI running as
JavaScript inside an otto VM, and now in Node/TypeScript. The earlier versions
are on the `python` and `golang` branches.

Goals: Pino logging; Koa with clean static serving; esbuild replacing webpack
with no separate client build step; Prettier and ESM everywhere; latest
TypeScript, strict as possible; a TS-native rewrite of the entity system;
`node:test` anchored by golden-master snapshots.

---

## Status

| Phase | Deliverable                                     | State                           |
| ----- | ----------------------------------------------- | ------------------------------- |
| 0     | Baseline, crash fixes, golden masters           | **done** (`98163b1`)            |
| 1     | Prettier, strict TS, ESM, esbuild               | **done** (`eddb32f`, `abe6715`) |
| 2     | Koa + Pino + one-command dev                    | **done** (`28530c1`)            |
| 3     | Bug sweep                                       | **done** (`6790567`)            |
| 4     | NPC framework, pathing, sheep                   | **done** (`c76423f`)            |
| —     | Review follow-ups: Zod, typed bodies, sanitizer | **done** (`badf28d`)            |
| —     | Phase 2 hygiene: shutdown, heartbeat, limits    | **done**                        |
| 5     | Entity rework + combat: wolf, zombie            | **done**                        |
| 6     | A*, npc layer, town species; retire legacy      | **done**                        |
| 7     | Cheats, README, dep audit                       | **done**                        |

### What landed, and where it deviated from the original plan

- **Runtime.** Node ≥ 26 runs `.ts` directly. `tsc` is
  typecheck-only; there is no build step. TypeScript resolved to 7.x, not the
  5.9 originally planned.
- **Tests** run from source via `node --test "test/*.test.ts"`; the planned
  interim `dist/` step was dropped once type stripping was in place.
- **Zod** was added during review as the parsing layer for both inbound client
  frames (`src/protocol.ts`) and event bodies (`src/eventParsing.ts`), with
  template literal types on `Event` bodies (`src/events.ts`) so malformed
  sends fail to compile. Prefer adding a schema over another `split`/
  `parseFloat` pair.
- **Chat sanitizing** is allowlist-based via TreeWalker
  (`src/client/sanitize.ts`), not a fixed regex.
- **Entities** follow [docs/entity-system.md](docs/entity-system.md): single
  inheritance with capabilities as components, not the otto framework's method
  chains. `src/entities/registry.ts` lists the class for each type.
- **Golden masters**: `dungeon-interior.json` was regenerated once, in phase 3,
  when three Go-fidelity bugs were fixed (20/784 tiles changed, portals
  unchanged), and some again when buildings became instanced (`dad36fe`).

---

## Deferred / known issues

Deliberately left alone so far, roughly in priority order:

- **Weapon kind, prefix and level never affect damage**, only sprites and drop
  tables. `damageOf()` in `src/entities/entity.ts` is where they would. Both the
  Go original and the Python one had the same TODO.
- **Region-edge sliding is client-authoritative** (`src/client/timing.ts`
  carries the TODO).
- **`ether` world** is half-designed: referenced throughout region validation
  and art exists, but `getTileset` throws for it and no generation path
  exists. Until then `isValidRegionID` turns it down, `/tel` included.
- **The `sak` (splash attack) and `giv` events** are specified in the protocol
  and emitted by nobody, as in Go.
- **Conversational NPCs** are below Python parity: `MarkovBot` generated
  replies to what players said, and both later ports reduced that to canned
  phrases. See the parity-gaps section of
  [docs/entity-system.md](docs/entity-system.md).
- Shops are populated with two extra homelies and then as a house, preserving a
  Go `fallthrough`. Faithful, but worth deciding whether it was intentional.
- `buildings.ts` `RoomType.Storage === RoomType.Bed` (both `"bed"`). Faithful
  to Go (`ROOM_STORAGE = ROOM_BED = "bedroom"`), so probably intentional.
- `dungeons.ts` indexes `terminalRooms` in the stairwell block without the
  length guard the boss/angel blocks have. Unreachable at
  `DUNGEON_MIN_SIZE = 3`, but fragile.

## Backlog beyond the original brief

- ~~Linting~~. Done, with oxlint rather than ESLint: `no-var`, `prefer-const`,
  and the rules that would have caught several phase-3 bugs (unused vars, switch
  fallthrough). It has no rule for mixed operators; Prettier's parentheses show
  the precedence of the confusing ones.
- **Shared protocol module** used by both server and client; the 3-char codes
  are currently duplicated between `src/events.ts` and `src/client/comm.ts`.
- Persistence. Nothing has ever persisted; the Python original used Redis.

## Verification

- **Golden masters** run on every `npm test`. If a diff is intentional,
  regenerate with `UPDATE_GOLDEN=1 npm test` and review the diff before
  committing — never regenerate to make a failure go away.
- **Protocol tests** cover frame builders, the inbound command parser, event
  body parsing, and region-ID round-trips.
- **Behavior tests** use the `FakeRegion` harness with an injected clock and a
  seeded RNG, so NPC decisions are replayable. Assert on observable behavior
  (broadcasts, position convergence), not internals.
- **Manual smoke checklist**: `test/SMOKE.md`. Run the sections a change touches
  in a browser via `npm run dev`.
