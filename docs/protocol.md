# The protocol

What the server and its clients say to each other. Every message is a plain
object with a `type`. The Zod schemas in `src/shared/messages.ts` define them
all, once, and the TypeScript types on both sides are inferred from those.

- **On the wire** a message is JSON. The server puts everything it has to say to
  a client in one go into one frame, which is an array of messages: all of what
  happens in a tick, or everything that a client's message leads to. The latter
  goes out right away rather than with the next tick, so that players do not see
  each other move late. A client sends its messages one by one.
- **Inside the server** the same objects travel from whoever makes them to
  whoever hears them. Nothing becomes a string before it gets to a socket, and
  nothing the server made itself is parsed or validated.
- **What a client sends** goes through its schema at the socket
  (`src/server/socketConnection.ts`). A message that does not fit is logged and
  dropped, and nobody else notices. A client that sends more than 16 KB at once
  is disconnected (`src/server/index.ts`).

The "Was" columns give the three-letter codes and string bodies these messages
had before, for anyone reading older code or its history.

## From the server, about the region

Broadcast to everyone in a region. Each has an `origin`: the eid of whoever it
comes from, or `null` for nobody. A broadcast skips its origin, so clients hear
nothing about their own player this way. What a client has to know about its own
player it is told directly, under the name `"local"` (`LOCAL_EID`).

| `type`             | Other fields                     | Was                                     | Sent by                                | Read by                     |
| ------------------ | -------------------------------- | --------------------------------------- | -------------------------------------- | --------------------------- |
| `entityAdded`      | `entity`                         | `add` `<entity json>\n<x> <y>`          | `Region.add`, `Region.introduce`       | `entities.ts`               |
| `entityUpdated`    | `changes`                        | `epu` `<json>\n<x> <y>`                 | `Animat`, `Player`, `SummonerBehavior` | `entities.ts`               |
| `entityOverridden` | `key`, `value`                   | `epu` as well                           | `Player`, for the `/epu` cheat         | `entities.ts`               |
| `entityDied`       |                                  | `ded`, empty                            | `Animat.die`                           | `deaths.ts`, entity inbox   |
| `entityRemoved`    |                                  | `del` `<eid>`                           | `Region.remove`                        | `entities.ts`, entity inbox |
| `chat`             | `x`, `y`, `text`                 | `cha` `<x> <y>\n<text>`                 | `Player`, `Speech`                     | `chat.ts`, entity inbox     |
| `sound`            | `sound`, `x`, `y`                | `snd` `<sound>:<x>:<y>`                 | `Entity.sound`, `Player.announceSound` | `sound.ts`                  |
| `particles`        | `macro`, `count`, `x`, `y`, `on` | `pma` `<x> <y> <macro> <count>[ <eid>]` | `Animat`, `Player`                     | `drawing.ts`                |

- `entity` is an `EntityRecord`: `eid`, `type`, `x`, `y`, `width` and `height`,
  and whatever of `velocity`, `direction`, `proto`, `image`, `code`, `speed`,
  `nametag`, `movement`, `clip` and `from` applies. `changes` is any of the same
  but for `eid` and `type`.
- `entityUpdated`, `entityOverridden`, `entityDied` and `entityRemoved` are about
  their `origin`, which is therefore never `null`.
- `entityOverridden` is separate because `/epu` sets any property to a string,
  numbers included, and `changes` would have to be typed as "anything" to allow
  it.
- `sound` is one of `WORLD_SOUNDS` (`src/shared/worldSounds.ts`). They are listed
  in [sounds.md](sounds.md). One that a player should hear too has no `origin`.
- `on` names the entity that particles stick to, and `x` and `y` are relative to
  it. If it is `null`, they are a place in the region.
- The position after an `add` or `epu` body is gone. Nothing read it.

## From the server, to one client

About that client's own player or its connection, so there is no `origin`.

| `type`         | Other fields | Was                                 | Sent by                            | Read by                                 |
| -------------- | ------------ | ----------------------------------- | ---------------------------------- | --------------------------------------- |
| `hello`        | `version`    | `haldo`                             | `Player`, on connecting            | `comm.ts`                               |
| `leavingLevel` |              | `flv`                               | `Player.enter`                     | `level.ts`                              |
| `level`        | `level`      | `lev<level json>`                   | `Player`, on arriving              | `level.ts`                              |
| `inventory`    | `slots`      | `inv` `<slot>:<code>:<count>[\n…]`  | `Player.updateInventory`           | `inventory.ts`, `playerStatsOverlay.ts` |
| `health`       | `health`     | `hea<health>`                       | `Player.sendHealth`                | `player.ts`                             |
| `youDied`      |              | `dea`                               | `Player.die`                       | `deaths.ts`                             |
| `effect`       | `effect`     | `efx` `<effect>`, `efc` to clear it | `Player.showEffect`, `clearEffect` | `effects.ts`                            |

- `hello` comes first. Its `version` is the server's `PROTOCOL_VERSION`
  (`src/shared/protocolVersion.ts`), which goes up with every change to the
  messages. A page with another one is running the bundle from before a deploy,
  so it reloads itself. If that did not help, or the browser blocks the storage
  it needs to know whether it already has, it asks the player to.
- `level` keeps the fields it had: `level` (tiles), `hitmap`, `tileset`,
  `portals`, `can_slide`, `w`, `h`, `x` and `y`.
- `slots` has an entry for every slot: `{ code, count }`, or `null` if it is
  empty.
- `effect` is `null` when there is no effect any more.
- `leavingLevel` makes a client forget every entity and wait. `entityAdded` for
  everyone in the new region follows, then `entityUpdated` with where `"local"`
  stands, and then `level`.

## From the client

| `type`  | Other fields                      | Was                             | Sent by        | Handled by                    |
| ------- | --------------------------------- | ------------------------------- | -------------- | ----------------------------- |
| `move`  | `x`, `y`, `velocity`, `direction` | `loc` `x:y:velX:velY:dirX:dirY` | `timing.ts`    | `Player.moveTo`               |
| `slide` | `x`, `y` of the region next door  | `lev` `x:y`                     | `level.ts`     | `Player.slideTo`              |
| `chat`  | `text`                            | `cha` `<text>`                  | `chat.ts`      | `handleCheat`, else broadcast |
| `cycle` | `to`: `"forward"` or `"back"`     | `cyc` `f` or `b`                | `inventory.ts` | `Inventory.cycle`             |
| `use`   | `slot`                            | `use` `<slot>`                  | `inventory.ts` | `Inventory.use`               |
| `drop`  |                                   | `dro` `0`, which was ignored    | `inventory.ts` | `Inventory.drop`              |

- Each part of `velocity` and `direction` is -1, 0 or 1. Whether `x` and `y` are
  inside the level is for `Player` to say, since that depends on the level.
- A `use` of an empty slot is ignored, and so is one of a weapon less than
  0.75 s after the player's last swing. The client is not told.
- Slash commands are chat. `text` stays as the player typed it, and
  `src/cheats.ts` reads it.

## Inside the server only

| `type`   | Other fields       | Was                    | Sent by                       | Read by      |
| -------- | ------------------ | ---------------------- | ----------------------------- | ------------ |
| `attack` | `x`, `y`, `weapon` | `dak` `<x> <y> <code>` | `Animat.strike`, `Pot.spring` | entity inbox |

A blow is broadcast like the messages about the region, with an `origin`, but
clients are only told what came of it. It is defined next to `RegionEvent` in
`src/events.ts`, and since it is not a `ServerMessage`, sending one to a client
does not compile. `weapon` is an item code, or `null` for bare hands, which used
to be spelled `"null"`.

## Gone

Nothing sent these, so they have no message: `spn` (spawn), `sak` (splash
attack), `giv` (give), `par` (single particles) and `err` (server error).
