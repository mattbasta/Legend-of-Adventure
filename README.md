# Legend of Adventure

An action adventure MMORPG that runs in the browser. Players explore an endless,
procedurally generated world of fields, towns, houses and dungeons together in
real time, collecting items and fighting (or fleeing from) whatever lives there.

The server is Node and TypeScript, the client draws to a canvas, and the two
talk over a WebSocket.

## Requirements

- Node 26 or newer. The server and tests run TypeScript directly, so there is no
  build step.
- A modern browser.

## Running locally

```bash
npm ci
npm run dev
```

Then open http://localhost:8080/. Open a second tab to get a second player.

`npm run dev` restarts the server when its source changes and rebuilds the
client bundle when the client's does. Reload the page to pick up either.

These environment variables are optional:

| Variable                | Default                                  | What                              |
| ----------------------- | ---------------------------------------- | --------------------------------- |
| `PORT`                  | `8080`                                   | port to listen on                 |
| `LOG_LEVEL`             | `debug` in development, otherwise `info` | log level, or `silent`            |
| `MAX_CONNECTED_PLAYERS` | `256`                                    | connections past this are refused |
| `MAX_SPECTATORS`        | `256`                                    | the same for spectators           |

### Controls

| Key                | Action                           |
| ------------------ | -------------------------------- |
| WASD or arrow keys | move                             |
| Space or L         | use the selected item, or attack |
| 1 to 5             | use the item in that slot        |
| J / K              | select the previous / next item  |
| Q or U             | drop the selected item           |
| T, Enter, Escape   | open chat, send, cancel          |

### Spectating

`/spectate/EID` shows what a player sees, without taking part. Type `/get #eid`
into chat to find out your own EID, which changes whenever you reconnect.

## Commands

| Command                | What                                                |
| ---------------------- | --------------------------------------------------- |
| `npm run dev`          | server and client bundling in one process, watching |
| `npm run build:client` | build the minified client bundle once               |
| `npm start`            | run in production mode                              |
| `npm test`             | run the tests                                       |
| `npm run typecheck`    | typecheck the server and the client                 |
| `npm run lint`         | lint everything with oxlint                         |
| `npm run format`       | format everything with Prettier                     |
| `npm run format:check` | check formatting without changing anything          |

`npm start` does not bundle the client, so run `npm run build:client` first.

## Layout

| Path                  | What                                                  |
| --------------------- | ----------------------------------------------------- |
| `index.ts`            | entry point                                           |
| `src/server/`         | HTTP and WebSocket server, development client bundler |
| `src/`                | players, regions, items and the wire protocol         |
| `src/terrainGen/`     | world generation                                      |
| `src/entities/`       | entities and NPC behavior                             |
| `src/client/`         | browser client, bundled to `www/`                     |
| `www/`                | static files: page, styles, images, sounds and music  |
| `test/`               | tests, terrain snapshots and a manual smoke checklist |
| `resources/tilesets/` | tileset data used by world generation                 |

## Status

The game was first written in Python in 2011, then ported to Go, and then to
TypeScript. All of it runs on the TypeScript version: the world, items, chat,
combat, and every creature and townsperson.

- [docs/entity-system.md](docs/entity-system.md) is the design for entities and
  NPC behavior.
- [PLAN.md](PLAN.md) covers known issues and ideas for later.
- [docs/sounds.md](docs/sounds.md) lists every sound, how to change one, and which
  are still missing. The sound editor is at `/editor/sounds`.
- [docs/sound-system.md](docs/sound-system.md) is the design for the synthesizer that
  makes them, and for the voices, echoes and ambience to come.
- [docs/deployment.md](docs/deployment.md) covers the Docker image and deployment.
- The [TypeScript Rewrite Tracking](https://github.com/users/mattbasta/projects/1)
  project tracks progress. The project is private.

The earlier versions are on the `python` and `golang` branches.

## Special Thanks

### Graphics

- [Henrique Lazarini](http://7soul1.deviantart.com/) - Some item sprites
- [RATED-RKOFRANKLIN](http://www.gdunlimited.net/forums/user/10621-rated-rkofranklin/) - Some sprites
- LordBagardo - Mob Sprites
- Kazzador - Zombie Sprite
- [Dust Collector](http://www.gdunlimited.net/forums/user/501-dust-collector/) - Various Sprites and Tiles

### Audio

- Evil Mind Entertainment
- Josh Stitt - Music Composition

The sounds are made by the game itself. They used to be recordings, by:

- Ralph Hinkle
- Ron Corbin - Zombie SFX (youtube.com/mrontheborder)
- Texaveryjr - Wood crate smashing
