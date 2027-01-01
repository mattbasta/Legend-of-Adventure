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
| `chat`             | `x`, `y`, `text`                 | `cha` `<x> <y>\n<text>`                 | `Player`, `Speech`                     | `chatLog.ts`, entity inbox  |
| `sound`            | `sound`, `x`, `y`, `args`        | `snd` `<sound>:<x>:<y>`                 | `Entity.sound`, `Player.sound`         | `sound.ts`                  |
| `particles`        | `macro`, `count`, `x`, `y`, `on` | `pma` `<x> <y> <macro> <count>[ <eid>]` | `Animat`, `Player`                     | `drawing.ts`                |

- `entity` is an `EntityRecord`: `eid`, `type`, `x`, `y`, `width` and `height`,
  and whatever of `velocity`, `direction`, `proto`, `image`, `code`, `speed`,
  `nametag`, `voice`, `movement`, `clip` and `from` applies. `changes` is any of the
  same but for `eid` and `type`.
- `voice` is how somebody talks (`src/shared/voices.ts`), and is left out for whoever does
  not. It comes with `entityAdded` and not again. A client is told that of its own
  player with an `entityUpdated` when it joins.
- `entityUpdated`, `entityOverridden`, `entityDied` and `entityRemoved` are about
  their `origin`, which is therefore never `null`.
- `entityOverridden` is separate because `/epu` sets any property to a string,
  numbers included, and `changes` would have to be typed as "anything" to allow
  it.
- `sound` is one of `WORLD_SOUNDS` (`src/shared/worldSounds.ts`). They are listed
  in [sounds.md](sounds.md). `args` says what happened, for those that go by it: the
  `weight` of what was swung, or the `force` of a blow, from 0 to 1. A player's own
  sounds are sent to its client as well, from `"local"`.
- `on` names the entity that particles stick to, and `x` and `y` are relative to
  it. If it is `null`, they are a place in the region.
- The position after an `add` or `epu` body is gone. Nothing read it.

## From the server, to one client

About that client's own player or its connection, so there is no `origin`.

| `type`         | Other fields | Was                                 | Sent by                              | Read by                                 |
| -------------- | ------------ | ----------------------------------- | ------------------------------------ | --------------------------------------- |
| `hello`        | `version`    | `haldo`                             | `Player`, `Spectator`, on connecting | `comm.ts`                               |
| `leavingLevel` |              | `flv`                               | `Player.enter`                       | `level.ts`, `timing.ts`                 |
| `level`        | `level`      | `lev<level json>`                   | `Player`, on arriving                | `level.ts`                              |
| `inventory`    | `slots`      | `inv` `<slot>:<code>:<count>[\n…]`  | `Player.updateInventory`             | `inventory.ts`, `playerStatsOverlay.ts` |
| `health`       | `health`     | `hea<health>`                       | `Player.sendHealth`                  | `player.ts`                             |
| `youDied`      |              | `dea`                               | `Player.die`                         | `deaths.ts`, `chat.ts`, `spectate.ts`   |
| `effect`       | `effect`     | `efx` `<effect>`, `efc` to clear it | `Player.showEffect`, `clearEffect`   | `effects.ts`                            |

- `hello` comes first. Its `version` is the server's `PROTOCOL_VERSION`
  (`src/shared/protocolVersion.ts`), which goes up with every change to the
  messages. A page with another one is running the bundle from before a deploy,
  so it reloads itself. If that did not help, or the browser blocks the storage
  it needs to know whether it already has, it asks the player to.
- `level` keeps the fields it had: `level` (tiles), `hitmap`, `tileset`,
  `portals`, `can_slide`, `w`, `h`, `x` and `y`. New is `kind`, the type of region
  (`src/shared/regionType.ts`), which decides what it sounds like.
- `slots` has an entry for every slot: `{ code, count }`, or `null` if it is
  empty.
- `effect` is `null` when there is no effect any more.
- `leavingLevel` makes a client forget every entity and wait. `entityAdded` for
  everyone in the new region follows, then `entityUpdated` with where `"local"`
  stands, and then `level`.

## From the client

| `type`  | Other fields                                | Was                             | Sent by        | Handled by                    |
| ------- | ------------------------------------------- | ------------------------------- | -------------- | ----------------------------- |
| `move`  | `x`, `y`, `velocity`, `direction`           | `loc` `x:y:velX:velY:dirX:dirY` | `timing.ts`    | `Player.moveTo`               |
| `slide` | `x`, `y` of the region next door, `arrival` | `lev` `x:y`                     | `level.ts`     | `Player.slideTo`              |
| `chat`  | `text`                                      | `cha` `<text>`                  | `chat.ts`      | `handleCheat`, else broadcast |
| `cycle` | `to`: `"forward"` or `"back"`               | `cyc` `f` or `b`                | `inventory.ts` | `Inventory.cycle`             |
| `use`   | `slot`                                      | `use` `<slot>`                  | `inventory.ts` | `Inventory.use`               |
| `drop`  |                                             | `dro` `0`, which was ignored    | `inventory.ts` | `Inventory.drop`              |

- Each part of `velocity` and `direction` is -1, 0 or 1. Whether `x` and `y` are
  inside the level is for `Player` to say, since that depends on the level.
- `arrival` is the `x` and `y` at which the player comes in, on the side it is
  coming from. It is part of the `slide` because a `move` there would be about
  the region that the player is leaving.
- The client sends a `move` on every new level but the first. The last one it
  sent may have been about the level before.
- A `use` of an empty slot is ignored, and so is one of a weapon less than
  0.75 s after the player's last swing. The client is not told.
- Slash commands are chat. `text` stays as the player typed it, and
  `src/cheats.ts` reads it.

## Spectators

The page at `/spectate/EID` shows what the player with that eid sees. It connects
to `/socket/spectate/EID`, while the game connects to `/socket`. Nothing links to
the page yet: `/get #eid` in chat tells players their own eid.

The eid of a player ends in random characters, unlike others. So nobody finds
players by counting, and after a restart an old address leads to nobody rather
than to somebody else. It is not a secret, though: `entityAdded` tells it to
everyone who has been in a region with the player.

The feed comes from `Player.watch`, which takes any `Viewer` (`src/viewer.ts`).
`Spectator` (`src/spectator.ts`) is the one that passes it on to a socket. There
are no messages of its own. A viewer gets:

- `hello` first, from `Spectator`, and then how things stand: `entityAdded` for
  everyone in the player's region, `entityUpdated` with the looks, position and course of
  `"local"`, the current `effect`, and `level`.
- From then on, everything about the region that the player's client gets, along
  with `leavingLevel`, `level`, `effect` and `youDied`. So it follows the player
  from region to region, and through death.
- What the player does itself: its moves, chat, sounds and particles, with
  `"local"` as their `origin`. Its own client is not told about those, or only
  about some of them, since it already knows. In that one respect a viewer hears
  more, and so the `"local"` of a spectator moves as the server says and not by
  keys.

It does not get `inventory`, `health`, or the replies to slash commands. Those
are only for whoever is playing, and the page has nowhere to show them.

A spectator is not in the region and nobody is told about it. It cannot say
anything: any text frame it sends, valid or not, ends its connection, and binary
ones are ignored as they are from players. The page does not try to reconnect
after a close code from 4000 up (`src/shared/closeCodes.ts`), and shows the
reason that comes with it.

| Code | When                                                              |
| ---- | ----------------------------------------------------------------- |
| 1013 | `MAX_SPECTATORS` are already watching. The page tries again       |
| 4000 | there is no such eid, or it is not a player's                     |
| 4001 | the player has left, or the server is restarting, so it soon will |
| 4002 | the spectator said something                                      |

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
