# Region generation design

How a region is put together, and why. Every region is now drawn this way,
and "Where it stands" says what that covers and what it does not. The last
three sections are the work that is left, in order, and the questions that
need an answer first.

**The design was written with fields and towns set aside**, and the sections
after "Where it stands" still read that way. They are on the canvas now all
the same, as they were, with what is wrong with a town still wrong. That is
listed at the end.

Line numbers are those of `master` at `6b13e20`, before any of it was built.
"How a region gets built today" and "What is wrong with it" describe that
commit, and are kept as the reason for the rest.

The interiors and dungeons came from the **Go** version (`terrain/` on the
`golang` branch) and were ported line for line, which is why they read the way
they do. In **Python** an interior was a single room drawn by hand.

## Where it stands

Every region is drawn on a canvas: fields with their towns and dungeon
entrances, dungeon rooms, houses and shops.

| What                      | Where                                      | Notes                                                                       |
| ------------------------- | ------------------------------------------ | --------------------------------------------------------------------------- |
| The canvas                | `src/terrainGen/canvas.ts`                 | `Canvas`, `Drawing`, pieces, nine patches, and `addEntity`                  |
| What plans share          | `src/terrainGen/plan.ts`                   | `Side`, and the `check` that every room can be walked to                    |
| Region types              | `src/terrainGen/regionKind.ts`             | `RegionKind` and `RegionAddress`; each generator exports its own kind       |
| Field tiles               | `src/terrainGen/fields/tiles.ts`           | roads and every town building; the ground is in `tilesets.ts`               |
| Fields                    | `src/terrainGen/fields/index.ts`           | `FIELD_KIND`, `drawField`: the ground, then a town or a dungeon entrance    |
| Dungeon entrances         | `src/terrainGen/fields/dungeonEntrance.ts` | `isDungeonEntrance` and `drawDungeonEntrance`                               |
| Towns                     | `src/terrainGen/fields/towns.ts`           | `isTown`, `drawTown`, and a function per building                           |
| Interior tiles            | `src/terrainGen/buildings/interiors.ts`    | the only file with those numbers in it                                      |
| The floor plan            | `src/terrainGen/buildings/floorPlan.ts`    | `planFloor` and `floorPlanOf`                                               |
| Houses and shops          | `src/terrainGen/buildings/index.ts`        | `BUILDING_KIND`, `drawBuilding`, `drawFloor` and a function per thing drawn |
| What chests and pots hold | `src/terrainGen/buildings/stock.ts`        | `chestContents` and `potSecret`                                             |
| Dungeon tiles             | `src/terrainGen/dungeons/tiles.ts`         | the only file with those numbers in it                                      |
| The level plan            | `src/terrainGen/dungeons/levelPlan.ts`     | `planLevel`, `getLevelPlan` and a `check` with more rules                   |
| Dungeon rooms             | `src/terrainGen/dungeons/index.ts`         | `DUNGEON_KIND`, `drawDungeon`, `drawDungeonRoom` and a table of room types  |

Each generator exports a `RegionKind`: how big a region of its type is, which
image and tile table it is drawn with, and the function that draws one.
`Terrain` looks the kind up by the region's type, makes the canvas, has the
kind draw on it, and takes from the drawing its tiles, its portals, its named
areas, who and what is there from the start and, worked out from the tiles,
its hitmap. That is all `terrain.ts` knows about any type of region.

A generator is handed the canvas and a `RegionAddress`, which is what the
region's id says: its type, its parent, its coordinates and its instance. No
generator knows about `Terrain` or `Region`. Whether a field has a town or a
way down to a dungeon is for `fields/` to say, with `isTown` and
`isDungeonEntrance`, and `regions.ts` asks there. The server reads no files to
generate a region: `resources/tilesets/` is gone, and so are
`featureTiles.ts`, `Terrain.fillArea` and the hitmap's drawing methods.

What comes out is tile for tile, wall for wall, portal for portal and
creature for creature what it was. Nine regions are pinned in `test/golden/`,
with who is in each. Before each old generator was deleted, a test drew with both and found
no difference: 7,800 buildings; 10,187 rooms of 500 dungeon levels, whose
plans were compared as well; and 300 plain fields, 3,000 towns and 2,000
dungeon entrances.

Where what was built differs from the sketches further down:

- **A room has a `column` and a `row`** in a floor plan, and not a place in
  tiles. Where that is on the region is for `drawFloor` to say. A dungeon
  room has the `x` and `y` of its region.
- **`check` returns its problems as sentences.** The one in `plan.ts` is for
  any plan. A dungeon's adds that the way out is in the room you arrive in
  and nowhere else, that joined rooms are side by side, and that there is a
  dead end for the stairs.
- **`canvas.portal` takes today's string** (`".."`) and where to arrive.
  Typed targets are item 8.
- **`canvas.addEntity` is what the sketches call `canvas.spawn`.** A
  generator puts who and what a region starts with on the canvas: a creature
  by its type, a chest with what it holds, a pot with its look and what it
  hides. `canvas.addEntityAnywhere` rolls for somewhere on that canvas with
  room for a body, so whoever is put on a room's floor is in that room.
  `Terrain.entities` keeps them, and `Region` only brings them to life. Its
  `populate` methods are gone.
- **Nobody is put anywhere in particular yet.** Who is in a region is rolled
  after it is drawn, with the dice and in the order that `Region` used, on a
  canvas that is the whole region but for its edge. Chests and pots are
  filled by a pass over the finished tiles, in `stock`, because their
  contents were always rolled row after row. So everyone is where they were:
  2,069 regions were built before and after, and the 10,616 creatures,
  chests and pots in them came out the same to the last digit and the last
  item. Putting the trader behind the counter changes who is where, and
  wants the dice of item 9 first.
- **One thing about those dice was kept.** A building's people are rolled
  from its door's number and not its town, so the same family is behind the
  third door of every town. Two more were kept and have since been put right.
  Nobody started along the bottom of a region, as a place was rolled as the
  top of a body and tested as its bottom. That moved everyone, and refilled
  the chests and pots of some buildings, which are rolled for after their
  people. And some of the swords in them had no picture. Only those that have
  one are rolled for now, which changed swords and nothing else.
- **The dice are one stream, thrown in the old order.** So `drawFloor`
  furnishes rooms in a second pass, `storage` throws chests at the whole
  room the way it always did, and `STORAGE_ROOM_CLEAR_COLUMN` is still
  there. In a dungeon room the cracks are thrown at the whole region, a
  statue is rolled for after them and apart from the table of room types,
  and the dice are still seeded by where the room is and not by which
  dungeon it is in. All of it goes with item 9.
- **A place in a level that no passage was dug to is still a region**, and
  is drawn as a room with no way in. The plan does not list it as a room.
- **`Drawing` is what the sketches call `Drawn`**, and has no hitmap of its
  own: `Terrain` works it out.
- **A canvas can be told that a cell is a wall whatever its tile**, with
  `block`, and told otherwise with `unblock`. Outdoors needs it twice: for
  the grass between the headstones that stand in a row, and for the old
  fault below.
- **There is no one table of region types.** Each kind is exported by its
  generator, and `terrain.ts` only says which type has which. `draw` is given
  the region's address and no dice yet, and the 52 of a building is still
  written out.
- **A town is not planned before it is drawn.** `drawTown` is the old spiral,
  drawing as it goes. Each building is a labelled child of the field, so
  `Terrain.areas` says where every house, shop and door is.

Items 1 to 7 and the drawing half of 16 are done. Not built: items 8
onwards.

What was found in towns and kept, so that nothing changed:

- **A road is sometimes laid over part of a building.** In 600 towns it
  happened to 42 buildings, one each in 42 towns. No two buildings
  overlapped.
- **A road laid over a wall leaves the wall.** Roads never touched the
  hitmap, so that part of the building looks like road and cannot be walked
  on: 282 cells in those 600 towns. `road` in `towns.ts` keeps it, in a few
  lines that can go.
- **A town can have up to three buildings more than its limit**: each side
  of the ring that is being built when the limit is reached gets one yet.

## How a region gets built today

`getRegion` makes a `Region`, whose constructor does everything in two calls
(`src/regions.ts:141`):

| Step                 | Where                                                 | What decides it                                           |
| -------------------- | ----------------------------------------------------- | --------------------------------------------------------- |
| Size                 | `regionSizes`, `src/terrain.ts:47`                    | the region type, and nothing else                         |
| Ground, fields only  | `Terrain` constructor, `src/terrain.ts:246`           | Perlin noise, then `rounding.round` in place              |
| What goes on it      | an `if` chain, `src/terrain.ts:259`                   | the region type, `isTown()` and `isDungeonEntrance()`     |
| Town                 | `generateTown`, `src/terrainGen/towns.ts:45`          | a spiral of stamps from `resources/tilesets/`, then roads |
| Dungeon entrance     | `src/terrain.ts:261`                                  | one stamp, somewhere                                      |
| Dungeon room         | `applyDungeon`, `src/terrainGen/dungeons.ts:199`      | a layout cached per dungeon, then drawing by coordinates  |
| House or shop        | `generateBuildings`, `src/terrainGen/buildings.ts:45` | a 3×3 grid of rooms, then 400 lines of drawing            |
| Walls you can't pass | beside every draw call, or a `.hitmap` file           | whoever drew the tile                                     |
| Portals              | `terrain.portals.add`, from three places              | a `.portals` file, the lobby loop, the dungeon room       |
| Who lives there      | `populateEntities`, `src/regions.ts:340`              | the region type, and a scan of the finished tiles         |
| What the client gets | `Region.describe`, `src/regions.ts:525`               | tiles, hitmap, tileset name, portals                      |

A region's size is fixed by its type: 28×28 for a dungeon room, 52×52 for a
house or a shop. The generator is handed that much and has to fit. The 52 is
three 15-tile rooms and two 3-tile hallways, and one to spare, but nothing
ties the number in `terrain.ts` to the room sizes in `buildings.ts`.

Everything above the last two rows happens inside a constructor, and writes
straight into the arrays it will be judged by. And the last decision, who
lives there, is made by another class in another file that is told nothing
about the first ten.

## What is wrong with it

**Tiles are numbers, written by index.** `buildings.ts` indexes
`terrain.tiles` by hand on 57 lines. A room's corners are 13, 8, 12 and 7
(`:148`), its back wall is `20 + (i % 3)` and three more like it (`:173`), the
door mat is 42, 43, 44 (`:195`), which are also the top edge of a carpet
(`:437`), and nothing says either. `drawCarpet` is nine tile numbers and the
offsets 3, 7, −4, −6, −8, −10 and −12 (`:434`). The shop counter is fifteen
assignments (`:461`). A dungeon room is the coordinates 4, 9, 11, 12, 13, 16
and 24 and the tiles 0, 1, 5, 6, 10, 11 and 15 (`dungeons.ts:208`). The
numbers leak: `regions.ts:422` knows that 58 is a chest and 59 a pot,
`test/buildings.test.ts` knows 41 and 46 (`:9`) and 13 (`:63`), and
`test/floorPlans.test.ts:11` has its own copy of the room sizes.

**Every function works in the region's coordinates.** A carpet is told where
its room is and adds the room's corner to everything it draws, then
multiplies by the region's width. Nothing can be drawn somewhere else, or at
another size, without rewriting its arithmetic, and nothing stops a function
drawing outside the room it was given.

**The same grid is walked three times.** Rooms (`buildings.ts:137`), hallways
(`:237`) and windows (`:408`) each loop over the 3×3 grid and work out `rx`
and `ry` again. The back wall is drawn by two copies of the same four lines
(`:173` and `:313`). The hallway to the right is 95 lines (`:246`), in
half-tile coordinates that count on `| 0` to land on a cell, and the one going
down ends in `VERT_HALLWAYSIZE_HEIGHT + 2 + 4` (`:387`).

**The generator reads its own output to find out what it did.** Crates and
pots go where `terrain.tiles[...] === 1`, and a doorway is told from a wall by
looking at the tiles either side (`:480`–`:514`). Chests are thrown at the
room until one lands on a 1 (`:533`). That is why furnishing happens inside
the hallway loop (`:398`): it has to wait for the hallways to be floor.

**Nothing can say that every room has to be reachable.** A doorway is floor
like any other, so a chest could land in one and close a room off. The fix
was a column that chests stay out of (`STORAGE_ROOM_CLEAR_COLUMN`, `:26`). The
layout rules could fill a corner room with no room beside it; the fix was a
changed coordinate (`:108`). In dungeons a cell that was never joined to the
level counted as a dead end and could be given the stairs down, which put 195
of 1,304 stairwells where nobody could walk; the fix was a flag
(`dungeons.ts:174`). That is one rule kept three times by hand, each time
after it was found broken, and the generator still has nowhere to state it.
`test/floorPlans.test.ts:100` checks it from outside, by flooding the hitmap
of a thousand buildings.

**Order is the contract.** Whether a room gets a carpet is a dice roll in the
middle of the room loop (`:228`). Move a line, or draw rooms in another order,
and every room after it changes. Nothing marks which lines are safe to move.

**Portals are side effects, addressed by strings.** A portal is appended to
`terrain.portals` from wherever the door happened to be drawn (`:217`,
`dungeons.ts:240`, `featureTiles.ts:62`). Its target is `".."`, `"."` or
`"house:0:0:I"`. Where you arrive is the business of the wrong side:
`house.portals` says `25 48`, which is a cell of the room that `buildings.ts`
will draw in another region, and the way back out says `0, 0` and relies on a
stack the player carries (`src/entities/player.ts:412`). Teleport into a
house, walk out, and the portal's own `0, 0` is all there is to go by.

**Entities are bolted on.** `populateEntities` knows the region type and the
hitmap, and nothing else. It drops everyone on a random open cell
(`regions.ts:343`), so a shopkeeper is behind the counter by luck. Chests and
pots are found by scanning every tile for 58 and 59 (`:422`), and filled from
loot tables that live in `Region` (`:439`). A chest is then three things that
do not know each other: a tile, a hitmap bit and an entity. When the entity
breaks, the other two stay, and there is an unseen wall where it stood.

**One stream of dice, and it is shared.** A building's floor plan is seeded
by its town and its instance (`buildings.ts:55`), but the people in it by the
instance alone (`regions.ts:341`), as `x` and `y` are always 0 indoors: house
3 is the same roll in every town. Dungeon rooms seed their cracks, statues
and monsters by room coordinates alone (`dungeons.ts:258`), so the room at
(0, 0) of every dungeon in the world rolls alike.

**Things are chosen and never built.** Six houses in ten and seven shops in
ten roll a stairs room (`buildings.ts:111`). It gets no stairs and no portal,
only no windows, and in a house it can be the room with the front door.
Dungeon rooms are typed treasure, mob drop, boss and angel (`dungeons.ts:35`,
`:179`), and nothing reads the type. `RoomType.Storage` and `RoomType.Bed`
are one value (`buildings.ts:14`, as in Go), so 230 of 300 sampled houses
have shop chests and none has a bed. The interiors tileset has a staircase, a
bed and a cabinet that nothing draws.

**The tests have to copy the generator.** `Terrain` takes a whole `Region` to
read five fields of it, so `test/golden.test.ts:42` fakes one with
`as unknown as Region`, as three newer tests do. The window test works out
where windows should be with its own copy of the room arithmetic
(`test/buildings.test.ts:13`). The snapshots pin tiles, hitmap and portals.
Who lives in a region is pinned by nothing, and there is one house and one
shop.

**The region type is switched on in five places.** Size
(`src/terrain.ts:47`), what to generate (`:259`), which tileset (`:308`), who
lives there (`src/regions.ts:357`) and which regions may exist at all
(`:624`). The entity system solved the same problem with
`src/entities/registry.ts`.

## What the design has to be good for

Beyond clearing the list above:

- **Instanced buildings.** `overworld,field:0:0,shop:0:0:3` is the third door
  in a town, and has its own floor plan.
- **An upstairs.** Adding a floor should be one new kind of room and a second
  floor in a list.
- **An art refresh**, with new tile numbers. They should be in one file per
  tileset.
- **AI-driven players**, and anything else that wants to ask what is in a
  region. Today the only answer is a grid of numbers.
- **Rules that can be stated.** "Every room can be walked to from the way in"
  should be written once.
- **Determinism.** A region is a function of its address. The golden
  snapshots should survive every step that is not meant to change the world.

## The design: functions that draw on a canvas, from the region inward

A generator is a function that is handed a **canvas** and the dice. It draws
what is its own, cuts the canvas into smaller ones, and hands each of those to
another function. A region draws rooms, a room draws its walls and hands over
its floor, the floor gets a carpet. No function knows where on the region it
is, or can draw outside what it was given.

Three things go with that:

- **The floor plan is worked out first, and is a value.** Which rooms there
  are and which join is decided before anything is drawn, and can be checked.
- **The canvas records what is declared on it.** A door calls
  `canvas.portal`, a chest calls `canvas.spawn`, and a room is a child with a
  name. Portals and entities stop being found afterwards.
- **Tile numbers live in one table per tileset.**

### The canvas

```ts
interface Canvas {
  readonly width: number;
  readonly height: number;

  /** A part of this canvas, with its own (0, 0). */
  child(x: number, y: number, w: number, h: number, label?: string): Canvas;
  /** The same, by how far each edge moves in. */
  inset(by: number | Partial<Insets>, label?: string): Canvas;

  set(x: number, y: number, tile: Tile): void;
  fill(tile: Tile): void;
  /** Corners, edges and a middle. Returns the middle, as a child. */
  fillNinePatch(patch: NinePatch, label?: string): Canvas;
  /** A small picture, such as the shop counter. */
  stamp(x: number, y: number, piece: Piece): void;

  /** Whether something could be put here: walkable, and not spoken for. */
  isFree(x: number, y: number): boolean;
  freeCells(): Point[];
  /** Nothing may be put on this canvas: it is the way through a door, say. */
  reserve(): void;

  /** Stepping onto this canvas takes you somewhere. */
  portal(target: PortalTarget): void;
  /** Something stands or lives here. */
  spawn(type: EntityType, x: number, y: number, details?: SpawnDetails): void;
}
```

- **Coordinates are the canvas's own.** A negative position counts from the
  far edge, as a negative subscript does in Python: `floor.set(-1, -1, tile)`
  is the bottom right cell, and `floor.child(5, -1, 3, 1)` is three cells of
  the bottom row. Sizes are never negative; moving edges in is `inset`.
- **Drawing outside a canvas throws.** A child that does not fit in its
  parent throws when it is made. A room that is too big for its building
  fails in the test that first draws it.
- **A patch's parts may be bigger than a tile.** A room's top edge is its
  border and four rows of back wall, repeating every three columns. That is
  still a nine patch, with a top that is five tiles tall, and one call draws
  the whole shell. Edges repeat in step with the canvas's own (0, 0).
- **The hitmap is not drawn.** The tile table says which tiles can be walked
  on, and the hitmap is worked out from the tiles at the end. Across 300
  generated houses, 300 shops and 806 dungeon rooms of every type, no tile is
  solid in one place and open in another, so nothing is lost.
- **A label costs nothing and is kept.** Every labelled child is listed in
  what the canvas returns, with its place and size.

What comes back when a region is done replaces what `Terrain` holds:

```ts
interface Drawn {
  tiles: Uint16Array;
  hitmap: Hitmap; // worked out from the tiles
  portals: DrawnPortal[]; // each with its area, its target and where to arrive
  spawns: Spawn[];
  areas: Area[]; // every labelled child: "room:1,2", "carpet", "front door"
}
```

### Tiles by name

One file per tileset names every tile, patch and piece the generator uses,
and nothing else may hold a tile number. It lives in the folder of the
generator that draws with it:

```ts
// src/terrainGen/buildings/interiors.ts
export const INTERIORS = {
  image: "tileset_interiors",
  floor: 1,
  chest: 58,
  pot: 59,
  mat: rows([42, 43, 44]),
  // prettier-ignore
  carpet: ninePatch([
    42, 43, 44,
    47, 48, 49,
    52, 53, 54,
  ]),
  room: ninePatch({
    topLeft: column(13, 16, 16, 16, 16),
    top: rows(
      [14, 14, 14],
      [20, 21, 22],
      [25, 26, 27],
      [30, 31, 32],
      [35, 36, 37],
    ),
    topRight: column(12, 15, 15, 15, 15),
    left: 16,
    middle: 1,
    right: 15,
    bottomLeft: 8,
    bottom: 9,
    bottomRight: 7,
  }),
  window: column(41, 46),
  counter: rows(
    [60, 61, 64, 62, 63],
    [65, 66, 66, 67, 68],
    [70, 71, 71, 72, 73],
  ),
  walkable: [1, 42, 43, 44, 47, 48, 49, 52, 53, 54, 59, 61, 62, 64, 66, 67],
} satisfies TileTable;
```

A piece can also be written as a picture with a legend, where that reads
better than rows of numbers. Pictures stop at pieces: a counter, a staircase,
a column of wall. A whole room as a picture needs one per combination of
doors, and is harder to keep than the function that draws it.

When the art is redone, these files are the whole of the change.

### The dice

```ts
interface Rng {
  range(min: number, max: number): number;
  odds(chance: number): boolean;
  pick<T>(from: T[], count: number): T[];
  /** Independent dice. The same label always gives the same ones. */
  fork(label: string): Rng;
}
```

A region's dice come from its whole id, parents and instance included. A room
takes `rng.fork("room:1,2")` and hands on forks of that. Adding a roll to one
room then changes nothing in any other, rooms can be drawn in any order, and
two regions cannot end up on one stream by mistake.

Forking changes every roll once, so it is a step of its own, late in the
migration. Until then every function is handed today's single generator and
is called in today's order.

### The plan

```ts
interface FloorPlan {
  rooms: Room[];
  links: Link[]; // which two rooms a hallway joins, and on which side
  entrance: RoomId;
}

interface Room {
  id: RoomId; // "room:1,2"; stable
  x: number; // on the region, in tiles
  y: number;
  type: RoomType;
  doors: Side[]; // worked out from the links
  windows: boolean; // no room behind it, and not a stairs room
}

/** Pure. Draws nothing. The same dice always give the same plan. */
function planFloor(type: RegionType, rng: Rng): FloorPlan;

/** Everything wrong with a plan. Empty for a good one. */
function check(plan: FloorPlan): Problem[];
```

`planFloor` is the first ninety lines of `generateBuildings` as they are,
returning what they work out. `getDungeonLayout` is already the same thing
for a dungeon level: it plans the level once and every room is cut from it.

`check` is where the rule about reachability lives: every room can be walked
to from the entrance, through the links, and a dungeon's stairs, boss and
angel are in rooms that are joined to the level. The tests run it over a few
thousand addresses. It would have failed on the corner room and on the
stairwells before anyone met them. The chest in a doorway is not a fault of
the layout, and is what `reserve` is for.

Only the layout is planned. What is in a room is decided by the function that
draws it.

### A house, from the outside in

```ts
export function drawFloor(canvas: Canvas, rng: Rng, plan: FloorPlan) {
  for (const room of plan.rooms) {
    const parts = roomShell(
      canvas.child(room.x, room.y, ROOM, ROOM, room.id),
      room,
    );
    if (room.id === plan.entrance) {
      frontDoor(parts.floor.child(5, -1, 3, 1, "front door"));
    }
    ROOMS[room.type](parts, rng.fork(room.id));
  }
  for (const link of plan.links) {
    hallway(canvas.child(...hallwayRect(link)), link.side);
  }
}

function roomShell(canvas: Canvas, room: Room): RoomParts {
  const floor = canvas.fillNinePatch(INTERIORS.room, "floor");
  const backWall = canvas.child(1, 1, canvas.width - 2, 4);
  if (room.windows) {
    for (let x = 3; x < backWall.width - 1; x += 3) {
      backWall.stamp(x, 1, INTERIORS.window);
    }
  }
  for (const side of room.doors) {
    threshold(floor, side).reserve();
  }
  return { floor, backWall };
}

function frontDoor(mat: Canvas) {
  mat.stamp(0, 0, INTERIORS.mat);
  mat.portal({ to: "parent" });
}

const ROOMS = {
  room: ({ floor }, rng) => {
    if (rng.odds(CARPET_ODDS)) {
      carpet(floor.inset(2, "carpet"));
    }
  },
  lobby: shopLobby,
  storage,
  bed: bedroom,
  stairs: staircase,
} satisfies Record<RoomType, (parts: RoomParts, rng: Rng) => void>;
```

One loop over the rooms, where there are three over the grid. Hallways are
drawn by the function that can see both rooms. A room keeps its doorways
clear because the plan told it where they are, so furnishing no longer has to
wait for the hallways to be floor.

### Before and after

The carpet today, and the storage room, which is in two files:

```ts
// src/terrainGen/buildings.ts:434
function drawCarpet(terrain: Terrain, x: number, y: number) {
  terrain.fillArea(x + 3, y + 7, ROOMSIZE_WIDTH - 6, ROOMSIZE_HEIGHT - 10, 48);
  terrain.tiles[(y + 7) * terrain.width + x + 3] = 42;
  terrain.tiles[(y + 7) * terrain.width + x + ROOMSIZE_WIDTH - 4] = 44;
  // …two more corners and four edges
}

// src/terrainGen/buildings.ts:523
const chestX = r.range(0, ROOMSIZE_WIDTH - 1);
const chestY = r.range(0, ROOMSIZE_HEIGHT - 5);
if (
  chestX === STORAGE_ROOM_CLEAR_COLUMN ||
  terrain.tiles[(chestY + y) * terrain.width + chestX + x] !== 1
) {
  i--;
  continue;
}
terrain.tiles[(chestY + y) * terrain.width + chestX + x] = 58;
terrain.hitmap.set(chestX + x, chestY + y);

// src/regions.ts:422, later, over every tile of the region
if (tile === 58) {
  this.placeChestShop(x, y + 0.75, rng);
}
```

And as they would be:

```ts
function carpet(canvas: Canvas) {
  canvas.fillNinePatch(INTERIORS.carpet);
}

function storage({ floor }: RoomParts, rng: Rng) {
  const count = rng.range(0, STORAGE_ROOM_MAX_CHESTS + 1);
  for (const { x, y } of rng.pick(floor.freeCells(), count)) {
    floor.set(x, y, INTERIORS.chest);
    floor.spawn(EntityType.chest, x, y, { holds: rollLoot(SHOP_CHEST, rng) });
  }
}
```

The same carpet goes in a room of any size, and a doorway is never a free
cell, which is what `STORAGE_ROOM_CLEAR_COLUMN` stands in for today.

The way out of a dungeon, today:

```ts
// src/terrainGen/dungeons.ts:237
if (room.type === DungeonRoomType.Lobby) {
  terrain.fillArea(11, 9, 6, 6, 10);
  terrain.fillArea(13, 10, 1, 1, 15);
  terrain.portals.add(new Portal(12, 9, 2, 2, "..", 14, 14));
}
```

And a whole dungeon room as it would be:

```ts
export function drawDungeonRoom(canvas: Canvas, rng: Rng, room: DungeonRoom) {
  const floor = canvas.fillNinePatch(DUNGEONS.cave, "floor");
  for (const side of room.passages) {
    passage(canvas.child(...PASSAGES[side]), side);
  }
  DUNGEON_ROOMS[room.type](floor, rng);
  cracks(floor, rng);
}

function wayOut(floor: Canvas) {
  const plate = floor.child(7, 5, 6, 6, "way out");
  plate.fill(DUNGEONS.plate);
  plate.set(2, 1, DUNGEONS.stairsUp);
  plate.child(1, 0, 2, 2).portal({ to: "parent" });
}

const DUNGEON_ROOMS = {
  room: maybeStatue,
  lobby: wayOut,
  stairwell: wayDown,
  treasure: hoard,
  mob_drop: ambush,
  boss: bossAndItsGuards,
  angel: angel,
} satisfies Record<DungeonRoomType, (floor: Canvas, rng: Rng) => void>;
```

Four of those seven do nothing today. The table is where they get something
to do, and leaving a type out of it does not compile.

### Portals and arrivals

```ts
type PortalTarget =
  | { to: "parent" }
  | { to: "child"; type: RegionType; x: number; y: number; instance?: number }
  | { to: "sibling"; x: number; y: number };
```

A portal names a region and never a coordinate in it. **Where you arrive is
the destination's business**: you come out beside the portal that leads back
to where you came from. The destination has been drawn by the time anyone
arrives, so that is a lookup in its `Drawn`. It takes `25 48` out of
`house.portals`, `14, 14` out of the dungeon, and the stack of entrances out
of the player.

The portals that town buildings carry come from `.portals` files, and keep
working: the lookup needs only a portal's area and its target.

### An upstairs

A building is planned in one go, as a dungeon level is:

```ts
interface BuildingPlan {
  floors: FloorPlan[]; // floors[0] is at street level
}
```

Each floor is a region, drawn by `drawFloor` from its own plan. The stairs
room has the same cell on both, which is what planning them together is for,
and `staircase` draws the stairs and declares a portal to the sibling above
or below. With that, an upstairs is one room function, a rule for which rooms
the second floor has, and the eight stair tiles the art already has.

### Who lives there

A function that draws a thing also says what stands on it. `storage` spawns
its chests where it drew them, with what they hold. `shopLobby` can spawn the
shopkeeper on the cells behind the counter it has just stamped. `Region`
makes what `Drawn.spawns` lists, and loses its scan for tiles 58 and 59 and
its loot tables.

People who may be anywhere in a room are spawned by that room's function on
one of its free cells. People who may be anywhere in the building are spawned
by `drawFloor`.

### Asking what is in a region

`Drawn.areas`, `portals` and `spawns` together say "a shop: a lobby with a
front door, a counter and a shopkeeper, a storage room to the north with
three chests". That is what an AI-driven player needs, and it comes from
labels the functions already pass. A view of it that leaves out what is
hidden, such as what a chest holds, is a small function over `Drawn`.

It is not a full account of the region: a carpet is in it only if someone
labelled the child it was drawn on. That is the price of not describing every
fixture as data, and it is a fair one. Nothing needs to know about carpets.

### Tests

- A room function is run on a canvas of its own, 15 tiles square, and its
  tiles compared. The window test stops copying the room arithmetic.
- `check` runs over the plans of a few thousand addresses.
- The flood of the finished hitmap in `test/floorPlans.test.ts` stays, as the
  check that what was drawn is what was planned.
- The golden snapshots stay as they are.

### One table per region type

Three of the five switches on the region type, for size, generator and
tileset, become one record, as `src/entities/registry.ts` is for entities:

```ts
const REGION_KINDS = {
  [RegionType.Field]: { size: [100, 100], tiles: FIELD, draw: drawField },
  [RegionType.Dungeon]: { size: [28, 28], tiles: DUNGEONS, draw: drawDungeon },
  [RegionType.Shop]: { size: FLOOR_SIZE, tiles: INTERIORS, draw: drawShop },
  [RegionType.House]: { size: FLOOR_SIZE, tiles: INTERIORS, draw: drawHouse },
} satisfies Record<RegionType, RegionKind>;
```

`FLOOR_SIZE` is worked out from the room and hallway sizes beside it, so the
52 stops being a second copy. `drawField` is today's code, called from a new
place and otherwise untouched. `draw` is given the region's id and its dice
and not a `Region`, so tests stop faking one.

Of the other two, the switch on who lives there empties as spawns move onto
the canvas, and keeps only the field's. Which regions may exist stays where
it is.

### What it costs

- **A `Canvas`**, of perhaps 200 lines, and a tile table per tileset.
- **`buildings.ts` is rewritten**, and comes out at well under half its 542
  lines. `dungeons.ts` loses its drawing and keeps its layout.
- **Keeping the snapshots through the rewrite is the fiddly part.** The new
  functions have to make the old code's dice rolls in the old code's order,
  and ask "is this cell free" in a way that agrees with "is this tile a 1".
  It is still worth it: it is the only proof that a rewrite of 500 lines of
  arithmetic changed nothing.
- **One day on which every building and dungeon changes**, when the dice are
  forked.
- **Order still matters inside a function.** A room draws its shell before
  its carpet. That is a few lines in one place and no longer a property of
  the whole file.

## What was considered and set aside

- **Describing every fixture as data, and drawing from the description.**
  An earlier draft of this document recommended it: a generator returned a
  list of carpets, chests and doors, and one builder drew them all. It makes
  everything about a region something that can be read, at the cost of a type
  per fixture, a table of how each is drawn, and two representations to keep
  in step. Only two readers were ever named for it, the reachability check
  and describing a region to a player, and both are served by the plan and by
  labels. For the rest it is a longer way of writing a function.
- **Rooms as pictures.** Good for a counter, bad for a room: hallways depend
  on the neighbours, so every room needs a picture per combination of doors.
  Kept for pieces only.
- **A toolkit without the plan.** Functions on a canvas and nothing else
  leave reachability unstated and two floors with nothing to agree through.

## Migration

Each step lands on `master` by itself. "Identical" means the six files in
`test/golden/` are byte for byte what they are now.

Six snapshots are too few to rewrite a generator against. Every rewriting
step therefore keeps the old function beside the new one until a
**differential test** has run both over a few hundred addresses and found
them equal, and deletes the old one and the test in the same commit.

| #   | Step                                                                                                                    | Snapshots                                               | Why                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------- |
| 1   | Pin who lives in a region, in new files beside the six; add a house, a shop and a dungeon room that is not the entrance | identical; new files added                              | only tests change                           |
| 2   | Tile tables: every interior and dungeon tile gets a name                                                                | identical                                               | names for the same numbers                  |
| 3   | The canvas, and dungeon rooms drawn on it                                                                               | identical                                               | the same cells, written another way         |
| 4   | The floor plan as a value, and `check`                                                                                  | identical                                               | the same rolls, returned and not drawn      |
| 5   | Building interiors drawn on the canvas                                                                                  | identical                                               | same dice, same order; the long one         |
| 6   | Portals and spawns declared on the canvas                                                                               | identical, and so are the new files from step 1         | same dice, same order                       |
| 7   | One table per region type                                                                                               | identical                                               | moves the switches, not what they choose    |
| 8   | Typed portals with arrivals                                                                                             | **portals change**; tiles and hitmap identical          | targets are typed, `destX` and `destY` go   |
| 9   | Dice that fork by name                                                                                                  | **house, shop and dungeon change**; the fields do not   | every roll indoors and underground moves    |
| 10  | An upstairs                                                                                                             | house and shop change if they rolled stairs; a new file | stairs are drawn at last                    |
| 11  | Furnish the dungeon's special rooms                                                                                     | identical, as the snapshot is an entrance; new files    | new things in rooms that had none           |
| 12  | Beds in bedrooms, chests in storage                                                                                     | **house changes**                                       | houses lose the chests they got by accident |
| 13  | People where they belong                                                                                                | identical; the residents' files change                  | places, not tiles                           |
| 14  | Describe a region to whoever asks                                                                                       | identical                                               | reads what the canvas kept                  |

Steps 1, 4 and 7 depend on nothing and can be done beside 2 and 3. Step 4 is
in the top quarter of `buildings.ts` and step 2 mostly in the rest. Steps 1
to 6 are the whole of the cleaning up, and a good place to stop and look.

Step 9 goes before any new content on purpose. After it, a new thing in a
room changes that room and nothing else.

## Proposed board items

In order. S is a few hours, M is one session, L is more than one.

1. **Pin populations and more regions before the generator moves** (S, no
   dependencies). Snapshot who is spawned where, and what chests and pots
   hold, into new files beside the existing six, which stay as they are. Add
   a second house and shop with instance numbers and a dungeon room that is
   not the entrance.
2. **Name every tile: tables for the interior and dungeon tilesets** (S, no
   dependencies). One module per tileset with a name for each tile. Replace
   every literal in `buildings.ts`, `dungeons.ts`, `regions.ts` and the
   tests. Snapshots identical.
3. **A canvas, and dungeon rooms drawn on it** (M, after 2). `Canvas` with
   `child`, `inset`, `fillNinePatch`, `stamp`, clipping and a hitmap worked
   out from the tile table. Dungeon rooms are the smallest thing to draw
   with it, and so the proof: `applyDungeon` becomes `drawDungeonRoom` and a
   table of room types. A differential test against the old drawing;
   snapshots identical.
4. **The floor plan as a value, and a check on it** (S, no dependencies).
   Pull `planFloor` out of `generateBuildings`, with the same rolls in the
   same order. Add `check`, for floor plans and for dungeon levels, and run
   it over a few thousand addresses. The floor plan tests read the plan and
   stop copying the room sizes. Snapshots identical.
5. **Building interiors drawn on the canvas** (L, after 3 and 4).
   `drawFloor`, `roomShell`, `hallway`, `carpet`, `frontDoor`, `shopLobby`
   and `storage` replace the 400 lines of drawing, with one loop over the
   rooms. A differential test over several hundred buildings; snapshots
   identical.
6. **Declare portals and spawns on the canvas** (M, after 1 and 5).
   `canvas.portal` and `canvas.spawn`. Chests and pots come from what was
   declared and not from a scan for tiles 58 and 59, and the loot tables
   leave `Region`. Same dice in the same order, so the files from item 1 do
   not change.
7. **One table per region type** (S, no dependencies). `REGION_KINDS`
   replaces the switches on size, generator and tileset. `Terrain` stops
   taking a `Region`. The field's entry wraps today's code.
8. **Typed portals with arrivals** (M, after 6). `PortalTarget` replaces
   `".."`, `"."` and the strings built from them. A traveller arrives beside
   the portal that leads back. `destX` and `destY` go, from `Portal` and
   from the `.portals` files, and so does the player's stack of entrances.
   Changes the `portals` of the `level` message, so `PROTOCOL_VERSION` goes
   up. Takes in the existing item "Portal travel: checks the bounce fix left
   open".
9. **Dice that fork by name** (S to write, M to review; after 5 and 6).
   Every interior's and dungeon room's dice come from its whole id, and
   every room and decision takes a named fork. Ends the shared streams. Room
   functions stop copying the old order: doorways are kept clear by
   `reserve`, and `STORAGE_ROOM_CLEAR_COLUMN` goes. The house, shop and
   dungeon snapshots change, once, and want looking at in the browser.
10. **An upstairs** (M, after 8 and 9). A second floor in `BuildingPlan`,
    the `staircase` function, and the stair tiles that are already in the
    art. Decide first how a floor is addressed (see the questions).
11. **Furnish the dungeon's special rooms** (M, after 9). Treasure, boss,
    mob drop and angel rooms get what their names say. The existing item "A
    boss or angel room can replace a dungeon's stairwell" is best fixed
    first, and `check` should then hold it.
12. **Beds in bedrooms, chests in storage** (S, after 9). Gives `Bed` and
    `Storage` their own values. Settles the existing item "Confirm storage
    rooms should be bedrooms".
13. **People where they belong** (S, after 9). The shopkeeper behind the
    counter, a household spread over its rooms. Settles the existing item
    "Confirm the shop population is intentional".
14. **Describe a region to whoever asks** (S to M, after 6; with "AI-driven
    players"). A view of the areas, portals and spawns with what is hidden
    left out.
15. **A broken chest should stop being a wall** (S, any time). Found on the
    way: the chest's hitmap bit outlives the chest. Needs a way to tell
    clients that the hitmap changed.
16. **Fields and towns on the canvas** (L, after 9; not planned in detail
    here). See "Left for later".

"Modular region and room generation" is this document.

## Open questions

1. **Negative numbers: positions only, or sizes too?** The sketch this
   design came from used `child(1, 4, -1, -1)`, where the last two are edges
   counted from the far side. That makes the same two arguments a size in
   one call and an edge in another. _Recommended: positions only_, with
   `inset` for moving edges in.
2. **Who rolls whether there is a carpet: `carpet`, or the room?**
   _Recommended: the room._ `carpet` then always draws one, a shop's lobby
   can always have one, and the room knows what it has when it places the
   next thing.
3. **How is a floor addressed?** As a sibling, with `y` as the floor
   (`shop:0:1:3` is upstairs in shop 3), or as a child of the floor below,
   the way a dungeon's next level is a child of its stairwell room?
   _Recommended: a sibling._ A building is planned in one go, and its floors
   are parts of one thing, as a dungeon's rooms are. Coming back down then
   needs no memory of how you went up.
4. **Keep the snapshots identical through steps 3 to 6, or fork the dice as
   each generator is rewritten?** The first is more work and leaves code that
   mimics the old order until step 9. The second is quicker and has nothing
   to compare against. _Recommended: identical._ It is the only strong check
   there is.
5. **Is one day on which every building and dungeon changes acceptable?**
   _Recommended: yes, and soon_, while nobody depends on the world. It should
   not be promised to stay still after that until persistence needs it to.
6. **Is what a chest holds rolled by the function that places it, or when
   the entity is made?** _Recommended: by the function._ Then `Region` has
   no dice of its own for it, and `Drawn` is the whole truth about a region.
7. **How much does the canvas keep?** Every labelled child, portal and
   spawn, or every call made on it? _Recommended: the first._ The second is
   the fixture list again, by another road.
8. **Should walls be picked by a pass, the way ground and roads are?** Paint
   "wall" and "floor", and let a table choose corners from the neighbours.
   It would delete the hallway corner code outright, and may not reproduce
   today's tiles exactly. _Recommended: not yet._ Decide it with the art
   refresh, when the tiles change anyway.
9. **Do houses keep their chests?** Most have some, by an accident of two
   room types sharing a value. _Recommended: no._ Beds in bedrooms, and
   chests in shops and dungeons, where finding one means something.

## Left for later

Fields and towns are drawn on the canvas, as they were. What is still wrong
there, for the rest of item 16:

- **The town spiral** (`fields/towns.ts`) is hard to read and draws as it
  goes. It wants planning first, as a floor and a level are, with a `check`
  that no two plots overlap and no road crosses one. The second fails today
  in about one town in fourteen.
- **A field and its town share dice.** The population of a field is seeded
  exactly like its town (`fields/index.ts`).
- **A town's people start anywhere** in a field 100 tiles wide.
- **`TOWN_MAX_EDGE` is 190** in a field that is 100 wide, so it never
  applies.
- **`perlin.ts`, `rounding.ts` and `tilesets.ts` are only for fields** and
  belong in `src/terrainGen/fields/`. They were left where they are because
  another branch was changing `tilesets.ts`.

Two things this list used to say are no longer so. A town numbers its doors
itself, and no longer counts portals. And town buildings did not need a
hitmap of their own: every tile of theirs is a wall wherever it is drawn, or
is not, but for the grass between the headstones.

Deliberately left alone:

- **Noise and rounding**, which were just reworked. They still work the
  ground out on their own, and `fields/index.ts` sets it on the canvas.
- **Region ids as strings.** They work, and nothing here needs them typed.
- **The ether**, which has its own item.
