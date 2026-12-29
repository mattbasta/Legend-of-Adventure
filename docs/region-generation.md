# Region generation design

How a region should be put together, and why. **This is a proposal.** Nothing
here is built yet; the last three sections are the work, in order, and the
questions that need an answer first.

Line numbers are those of `master` at `4524bc0`.

The interiors and dungeons came from the **Go** version (`terrain/` on the
`golang` branch) and were ported line for line, which is why they read the way
they do. In **Python** an interior was a single room drawn by hand.

## How a region gets built today

`getRegion` makes a `Region`, whose constructor does everything in two calls
(`src/regions.ts:139`):

| Step                 | Where                                                 | What decides it                                           |
| -------------------- | ----------------------------------------------------- | --------------------------------------------------------- |
| Size                 | `regionSizes`, `src/terrain.ts:47`                    | the region type                                           |
| Ground, fields only  | `Terrain` constructor, `src/terrain.ts:251`           | Perlin noise, then `rounding.round` in place              |
| What goes on it      | an `if` chain, `src/terrain.ts:264`                   | the region type, `isTown()` and `isDungeonEntrance()`     |
| Town                 | `generateTown`, `src/terrainGen/towns.ts:45`          | a spiral of stamps from `resources/tilesets/`, then roads |
| Dungeon entrance     | `src/terrain.ts:266`                                  | one stamp, somewhere                                      |
| Dungeon room         | `applyDungeon`, `src/terrainGen/dungeons.ts:199`      | a layout cached per dungeon, then drawing by coordinates  |
| House or shop        | `generateBuildings`, `src/terrainGen/buildings.ts:45` | a 3×3 grid of rooms, then 400 lines of drawing            |
| Walls you can't pass | beside every draw call, or a `.hitmap` file           | whoever drew the tile                                     |
| Portals              | `terrain.portals.add`, from three places              | a `.portals` file, the lobby loop, the dungeon room       |
| Who lives there      | `populateEntities`, `src/regions.ts:338`              | the region type, and a scan of the finished tiles         |
| What the client gets | `Region.toString`, `src/regions.ts:519`               | tiles, hitmap, tileset name, portals                      |

Two things stand out. Everything above the last two rows happens inside a
constructor, and writes straight into the arrays it will be judged by. And the
last decision, who lives there, is made by another class in another file that
is told nothing about the first ten.

## What is wrong with it

**The region type is switched on in five places.** Size
(`src/terrain.ts:47`), what to generate (`:264`), which tileset (`:316`), who
lives there (`src/regions.ts:355`) and which regions may exist at all
(`:607`). A new kind of region is an edit to each, and nothing says so if one
is missed. The entity system solved the same problem with
`src/entities/registry.ts`.

**Tiles are numbers, written by index.** `buildings.ts` indexes
`terrain.tiles` by hand on 57 lines. A room's corners are 13, 8, 12 and 7
(`:148`), its back wall is `20 + (i % 3)` and three more like it (`:172`), the
door mat is 42, 43, 44 (`:196`), which are also the top edge of a carpet
(`:437`), and nothing says either. `drawCarpet` is nine tile numbers and the
offsets 3, 7, −4, −6, −8, −10 and −12 (`:434`). The shop counter is fifteen
assignments (`:458`). A dungeon room is the coordinates 4, 9, 11, 12, 13, 16
and 24 and the tiles 0, 1, 5, 6, 10, 11 and 15 (`dungeons.ts:208`). The
numbers leak: `regions.ts:420` knows that 58 is a chest and 59 a pot,
`test/buildings.test.ts:9` knows 13, 41 and 46, and
`test/floorPlans.test.ts:11` has its own copy of the room sizes.

**The same grid is walked three times.** Rooms (`buildings.ts:137`), hallways
(`:237`) and windows (`:408`) each loop over the 3×3 grid and work out `rx`
and `ry` again. The back wall is drawn by two copies of the same four lines
(`:172` and `:303`). The hallway to the right is 95 lines (`:246`), in
half-tile coordinates that count on `| 0` to land on a cell, and the one going
down ends in `VERT_HALLWAYSIZE_HEIGHT + 2 + 4` (`:387`).

**The generator reads its own output to find out what it did.** Crates and
pots go where `terrain.tiles[...] === 1`, and a doorway is told from a wall by
looking at the tiles either side (`:479`–`:521`). Chests are thrown at the
room until one lands on a 1 (`:533`). That is why furnishing happens inside
the hallway loop (`:398`): it has to wait for the hallways to be floor.

**Nothing can say that every room has to be reachable.** A doorway is floor
like any other, so a chest could land in one and close a room off. The fix is
a column that chests stay out of (`STORAGE_ROOM_CLEAR_COLUMN`, `:26`). The
layout rules could fill a corner room with no room beside it; the fix is a
changed coordinate (`:108`). Both keep one rule, that you can walk from the
front door to every room, and the generator has nowhere to state it.
`test/floorPlans.test.ts:100` checks it from outside, by flooding the hitmap
of a thousand buildings. Dungeons have the same gap and it is open: a cell
that was never joined to the level has no passages out, so it counts as a
dead end (`dungeons.ts:173`) and can be given the stairs down. In 2,000
dungeons that is 195 of 1,304 stairwells, about 15%, which nobody can walk
to. It is on the board as "Some dungeon stairwells can't be reached on foot".

**Order is the contract.** Whether a room gets a carpet is a dice roll in the
middle of the room loop (`:228`). Move a line, or draw rooms in another order,
and every room after it changes. Nothing marks which lines are safe to move.

**Portals are side effects, addressed by strings.** A portal is appended to
`terrain.portals` from wherever the door happened to be drawn (`:217`,
`dungeons.ts:240`, `featureTiles.ts:62`). Its target is `".."`, `"."` or
`"house:0:0:I"`, and `:I` becomes the number of portals the terrain has so far
(`featureTiles.ts:56`), so a building's identity is a count of something else.
Where you arrive is the business of the wrong side: `house.portals` says
`25 48`, which is a cell of the room that `buildings.ts` will draw in another
region, and the way back out says `0, 0` and relies on a stack the player
carries (`src/entities/player.ts:286`). Teleport into a house, walk out, and
you are at the corner of the field.

**Entities are bolted on.** `populateEntities` knows the region type and the
hitmap, and nothing else. It drops everyone on a random open cell
(`regions.ts:341`), so a shopkeeper is behind the counter by luck, and a
town's soldiers can start anywhere in a field 100 tiles wide. Chests and pots
are found by scanning every tile for 58 and 59 (`:414`), and filled from loot
tables that live in `Region` (`:437`). A chest is then three things that do
not know each other: a tile, a hitmap bit and an entity. When the entity
breaks, the other two stay, and there is an unseen wall where it stood.

**One stream of dice, and it is shared.** The population of a field is seeded
exactly like its town (`regions.ts:339`, `towns.ts:53`), so the two are drawn
from the same numbers. A building's floor plan is seeded by its town and its
instance (`buildings.ts:54`), but the people in it by the instance alone, as
`x` and `y` are always 0 indoors: house 3 is the same roll in every town.
Dungeon rooms seed their
cracks, statues and monsters by room coordinates alone (`dungeons.ts:258`),
so the room at (0, 0) of every dungeon in the world rolls alike.

**Things are chosen and never built.** Six houses in ten and seven shops in
ten roll a stairs room (`buildings.ts:111`). It gets no stairs and no portal,
only no windows, and in a house it can be the room with the front door. Dungeon rooms
are typed treasure, mob drop, boss and angel (`dungeons.ts:126`, `:179`), and
nothing reads the type. `RoomType.Storage` and `RoomType.Bed` are one value
(`buildings.ts:14`, as in Go), so 230 of 300 sampled houses have shop chests
and none has a bed.
The interiors tileset has a staircase, a bed and a cabinet that nothing draws.

**The tests have to copy the generator.** `Terrain` takes a whole `Region` to
read five fields of it, so `test/golden.test.ts:33` fakes one with
`as unknown as Region`, as two newer tests do, and copies `isTownPos` and
`isDungeonPos` (`:16`), which are private to `regions.ts`. The snapshots pin tiles, hitmap and
portals. Who lives in a region is pinned by nothing, and there is one house
and one shop.

**Rooms outside a dungeon's layout are not refused.** Past the right or
bottom edge `applyDungeon` returns early and leaves 28×28 tiles of open floor;
past the left or top it throws (`dungeons.ts:203`). Only a teleport gets
there today.

## What the design has to be good for

Beyond clearing the list above:

- **Instanced buildings.** `overworld,field:0:0,shop:0:0:3` is the third door
  in a town. The instance has to come from the town, not from a count.
- **An upstairs.** Adding a floor should be one new kind of room and a second
  floor in a list.
- **An art refresh**, with new tile numbers. They should be in one file per
  tileset.
- **A server-side renderer, AI-driven players and structured messages**, all
  of which will want to ask what is in a region. Today the only answer is a
  grid of numbers.
- **Edge rounding** was just reworked. It should be a pass that the rest of
  the pipeline calls, unchanged.
- **Rules that can be stated.** "Every room and every portal can be walked to
  from every way in" should be written once and hold for every region, not
  kept by a constant here and a coordinate there.
- **Determinism.** A region is a function of its address. The golden
  snapshots should survive every step that is not meant to change the world.

## Three candidates

The same two cases in each: the carpet, and a storage room with its chests.
The sketches lean on small helpers that do not exist yet, such as `rng.pick`.
Today the two cases are this, and the second is in two files:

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

// src/regions.ts:416, later, over every tile of the region
if (tile === 58) {
  this.placeChestShop(x, y + 0.75, rng);
}
```

### A. A drawing toolkit

Keep generators as functions that draw, and give them something better to
draw with.

- **Core types.** A `Canvas` over the tiles and hitmap, with `sub(rect)` to
  work in a room's own coordinates, and a `Theme` per tileset that names its
  tiles and the patterns made of them (a nine-slice frame, a repeating strip,
  a stamp).
- **A room** is a function `(room: Canvas, rng: RNG) => void`. A **feature**
  is a stamp. A **recipe** is the function that calls them, still chosen by a
  switch.
- **Portals and entities** are recorded through the canvas at the point where
  the door or chest is drawn: `room.portal(area, target)`,
  `room.spawn(type, at)`. They are still side effects, but of the right code.
- **Randomness** is one generator handed down, as today. Order still decides.

```ts
function carpet(room: Canvas) {
  room.inset({ top: 7, right: 3, bottom: 3, left: 3 }).frame(INTERIORS.carpet);
}

function storage(room: Canvas, rng: RNG) {
  for (const at of rng.pick(room.floorCells(), rng.range(0, 8))) {
    room.put(at, INTERIORS.chest); // the theme says a chest is solid
    room.spawn(EntityType.chest, at);
  }
}

// A dungeon room.
function lobby(room: Canvas) {
  room.center(6, 6).fill(DUNGEONS.plate);
  room.put({ x: 13, y: 10 }, DUNGEONS.stairsUp);
  room.portal({ x: 12, y: 9, width: 2, height: 2 }, "..");
}
```

It is cheap, every step keeps the snapshots, and it ends the hand-drawing.
What it leaves is everything that comes from having only the drawing: nobody
can ask what a room is, the region type is still switched on, and a second
floor has to agree with the first about where the stairs are with nothing to
agree through.

### B. Plan, then build

A generator **returns a description and draws nothing**. One builder draws
every description.

- **Core types.** A `RegionPlan` is plain data: a list of `Space`s (a room, a
  hallway, a plot in a town), each with its bounds, what it is for, its
  `Fixture`s and its residents. A `Fixture` is a discriminated union: carpet,
  window, door, counter, chest, stamp. `FIXTURES` has one definition per
  kind, which is the only code that draws it, and leaving one out does not
  compile.
- **A room** is a list of small functions that each return fixtures. A
  **feature** is a fixture. A **recipe** is a record per region type, in a
  registry.
- **Portals and entities** are declared by fixtures. A door says where it
  leads; a chest says what is in it. The builder collects them.
- **Randomness** is a `Seed` that splits by name: each room and each decision
  has its own stream, so order stops mattering.

```ts
const maybeCarpet: Furnisher = (room) =>
  room.seed.child("carpet").rng().uniform() > 0.5
    ? [{ kind: "carpet", area: room.claim(inset(room.floor, 2)) }]
    : [];

const chests: Furnisher = (room) => {
  const rng = room.seed.child("chests").rng();
  return rng
    .pick(room.freeCells(), rng.range(0, 8))
    .map((at) => ({ kind: "chest", at, contents: rollLoot(SHOP_CHEST, rng) }));
};

const ROOMS = {
  lobby: [entrance],
  shopLobby: [entrance, counter, wares],
  plain: [maybeCarpet],
  storage: [chests],
  stairs: [staircase],
} satisfies Record<RoomPurpose, Furnisher[]>;

// And each fixture is drawn in one place:
const FIXTURES = {
  carpet: {
    draw: (canvas, f, theme) => canvas.sub(f.area).frame(theme.carpet),
  },
  chest: {
    draw: (canvas, f, theme) => canvas.put(f.at, theme.chest),
    entity: (f) => ({ type: EntityType.chest, at: f.at, contents: f.contents }),
  },
  // …
} satisfies FixtureDefs;
```

A dungeon room is the same shape with another table:

```ts
const DUNGEON_ROOMS = {
  room: [cracks, maybeStatue],
  lobby: [cracks, wayOut],
  stairwell: [cracks, wayDown],
  treasure: [cracks, hoard],
  mobDrop: [cracks, ambush],
  boss: [cracks, bossAndItsGuards],
  angel: [cracks, angel],
} satisfies Record<DungeonRoomType, Furnisher[]>;
```

It costs more types and a second representation. It is the only one of the
three in which the questions "what is this room", "where is the door" and "who
lives here" have an answer that is not a tile number.

### C. Prefabs and a legend

Write rooms as pictures. The generator only picks and arranges them.

- **Core types.** A `Prefab` is a grid of symbols with a legend, plus markers.
  `resources/tilesets/*.tiles` are this already, with tile numbers for
  symbols and two more files beside each for the hitmap and the portals.
- **A room** is a prefab, or several to pick from. A **feature** is a prefab.
  A **recipe** is a list of slots and what may go in each.
- **Portals and entities** are marker symbols in the picture.
- **Randomness** picks a prefab per slot and resolves each marker, each from
  a seed named after the slot.

```ts
const storageRoom = prefab`
  ###############
  #WWWWWWWWWWWWW#
  #WWWWWWWWWWWWW#
  #WWWWWWWWWWWWW#
  #WWWWWWWWWWWWW#
  #.....???.....#
  #..ccccccccc..#
  #??ccccccccc??#
  …
`({
  "#": "wall",
  W: "backWall",
  ".": "floor",
  c: "carpet",
  "?": maybe("chest", 0.2),
});
```

A finishing pass picks the tiles from each cell's neighbours, as
`rounding.ts` does for ground and `smoothRoads` does for roads, so a carpet's
border needs no code at all.

It is the best of the three for set pieces: the counter, the stairs plate, a
boss's hall. It is the worst for anything that varies. Hallways depend on the
neighbours, so every room needs a picture per combination of doors, or the
markers grow into a language. Variety becomes drawing work. And today's
interiors cannot be reproduced by it, so the house and shop snapshots would
change on the first day, with nothing to compare against.

### Side by side

|                                              | A. Toolkit       | B. Plan, then build      | C. Prefabs               |
| -------------------------------------------- | ---------------- | ------------------------ | ------------------------ |
| Tile numbers out of generation code          | yes              | yes                      | yes                      |
| Hand-placed coordinates gone                 | yes              | yes                      | yes                      |
| Portals and entities declared with the space | as side effects  | as data                  | as markers               |
| Something to ask what a region contains      | no               | the plan                 | the picture, per prefab  |
| An upstairs                                  | hard-coded twice | a second floor in a plan | a second set of pictures |
| Dice independent of order                    | no               | yes                      | yes                      |
| Reachability stated once and checked         | no               | on the plan              | per prefab, by eye       |
| Snapshots identical while migrating          | every step       | until two marked steps   | no                       |
| Cost                                         | small            | medium                   | medium, then per room    |

## Recommendation

**B, reached by way of A, with C's prefab kept as one kind of fixture.**

The reasons, in order of weight:

1. **The complaint is that things are bolted on, and only a plan unbolts
   them.** Portals and entities are afterthoughts today because the generator
   forgets what it made as soon as it has drawn it. A toolkit lets it note
   them down in passing, which is better, but the region still ends up as
   tiles plus two lists. Under B the door is the thing, and its tile, its
   portal and where you arrive through it are three readings of it.
2. **Everything planned for later wants to read a region, not look at it.**
   An AI-driven player needs "a shop, a counter, a door to the south, three
   chests in the back room". A structured level message can carry it. A
   renderer can draw from it. Under A each of those learns tile numbers.
3. **A rule can be checked on a plan.** The last two fixes to buildings both
   kept rooms reachable, each by hand, and the same fault is still open in
   dungeons. A plan lists its spaces and the doorways between them, so the
   rule is a function that runs on every plan in the tests.
4. **A building with floors, and a dungeon level, are bigger than a region.**
   `getDungeonLayout` already knows this: it plans a whole level once and
   every room is cut from it. That is B in embryo, and the stairs need the
   same thing.
5. **A is not an alternative so much as the first third of B.** The themes
   and the canvas are what B's builder draws with. Doing A first is how the
   migration starts, and it could stop there and still have been worth it.
6. **C is right about set pieces and wrong as a rule.** Town buildings stay
   prefabs. The counter probably becomes one.

### Layers

```
World       which fields are towns, and which have a way down
Structure   a town, a building with its floors, a dungeon level
Region      one field, one floor, one dungeon room: a plan, then a build
Space       a room, a hallway, a plot, a road
Fixture     a carpet, a counter, a chest, a window, a door, a stamp
```

A **structure** is whatever is planned in one go. It may cover several
regions, and each region's plan is cut from it. That is how two floors agree
on where the stairs are, and how a town numbers its buildings.

Every layer is a pure function of an address and a seed, returns plain data,
and can be cached. Only `build` writes tiles.

### The types

```ts
/** What a recipe is given: where the region is, and its own dice. */
interface Site {
  address: RegionAddress; // world, parents, type, x, y, instance
  seed: Seed;
}

interface RegionRecipe {
  size: Size;
  theme: Theme;
  /** Pure. Draws nothing. The same site always gives the same plan. */
  plan(site: Site): RegionPlan;
  /** Whether a region of this type may hang off this one. */
  admits(child: RegionAddress, site: Site): boolean;
}

const RECIPES = {
  [RegionType.Field]: field,
  [RegionType.Dungeon]: dungeonRoom,
  [RegionType.Shop]: shopFloor,
  [RegionType.House]: houseFloor,
} satisfies Record<RegionType, RegionRecipe>;

interface RegionPlan {
  ground: Ground; // noise for a field, one material otherwise
  spaces: Space[];
  doorways: Doorway[];
}

/** Where two spaces meet. Nothing may stand in one. */
interface Doorway {
  between: [SpaceId, SpaceId];
  cells: Rect;
}

interface Space {
  id: SpaceId; // "room:1,2", "hall:1,2:east", "plot:4"; stable
  shell: "room" | "hallway" | "open"; // how it is walled in
  purpose: Purpose; // "lobby", "storage", "boss", "plot", "wilds", …
  bounds: Rect;
  fixtures: Fixture[];
  residents: Resident[];
}

type Fixture =
  | { kind: "carpet"; area: Rect }
  | { kind: "window"; at: Point }
  | { kind: "door"; at: Point; width: number; leadsTo: PortalTarget }
  | { kind: "stairs"; at: Point; leadsTo: PortalTarget }
  | { kind: "counter"; at: Point }
  | { kind: "chest"; at: Point; contents: string[] }
  | { kind: "pot"; at: Point; variant: number; hides: PotContents | null }
  | { kind: "stamp"; at: Point; prefab: PrefabName; leadsTo?: PortalTarget };
// …and crate, statue, crack.

interface Resident {
  type: EntityType;
  where: { at: Point } | "anywhere"; // anywhere in its space, that is
}
```

`build` runs a short list of passes, and what it returns replaces `Terrain`:

```ts
interface BuiltRegion {
  tiles: Uint16Array;
  hitmap: Hitmap;
  portals: Portal[]; // collected from fixtures
  spawns: Spawn[]; // from fixtures and residents, with places settled
  plan: RegionPlan; // kept, for whoever wants meaning and not tiles
}

const PASSES = [ground, shells, fixtures, finish, portals, spawns];
```

`ground` is where **rounding** lives: noise into levels, `settle`, `round`,
exactly as now, except that the levels are kept beside the tiles and not
overwritten by them. `finish` is the road smoothing. `spawns` settles every
"anywhere" against the finished hitmap. `Region` then only has to make what
it is handed, and loses its 150 lines of population and loot.

The plan stays **free of live references and JSON-round-trippable**, for the
same reason event payloads are: it can then be snapshotted, sent, stored or
diffed without anyone having planned for it.

### Seeds

```ts
interface Seed {
  /** An independent seed. The same label always gives the same one. */
  child(label: string | number): Seed;
  /** A new generator. Asked twice, it gives the same numbers twice. */
  rng(): RNG;
}
```

A region's seed is derived from its whole address, instance included. A room
takes `seed.child("room:1,2")`, its carpet takes `.child("carpet")`, and the
population takes `.child("residents")`. Adding a roll to one room then
changes nothing in any other, plans can be made in any order, and two
consumers cannot end up on one stream by mistake.

Switching to this changes every dice roll once, so it is a step of its own.
Until then a recipe is handed today's single generator, and makes its rolls
in today's order.

### Themes

One file per tileset names every tile the generator uses, and nothing else
may hold a tile number:

```ts
export const INTERIORS = {
  image: "tileset_interiors",
  floor: 1,
  wall: frame({ nw: 13, n: 14, ne: 12, w: 16, e: 15, sw: 8, s: 9, se: 7 }),
  backWall: strip({ every: 3, rows: [20, 25, 30, 35] }),
  carpet: frame({
    nw: 42,
    n: 43,
    ne: 44,
    w: 47,
    c: 48,
    e: 49,
    sw: 52,
    s: 53,
    se: 54,
  }),
  window: column([41, 46]),
  chest: 58,
  pot: 59,
  walkable: [1, 42, 43, 44, 47, 48, 49, 52, 53, 54, 59, 61, 62, 64, 66, 67],
} satisfies Theme;
```

`walkable` is there because **the hitmap follows from the tiles**. Across 300
generated houses, 300 shops and 806 dungeon rooms of every type, no tile is solid
in one place and open in another. Indoors and underground the hitmap can be
worked out from what was drawn and need not be drawn a second time beside it.
Town prefabs keep their own `.hitmap`, since a roof is one picture cut into
tiles and you can walk behind part of it.

`FIELD` in `tilesets.ts` and the road tables in `towns.ts` are already this,
for ground and roads. They move in as they are.

When the art is redone, the themes and the prefab files are the whole of the
change, and a snapshot of the **plan** would not change at all.

### Portals and arrivals

```ts
type PortalTarget =
  | { to: "parent" }
  | { to: "child"; type: RegionType; x: number; y: number; instance?: number }
  | { to: "sibling"; x: number; y: number };
```

A portal names a region and never a coordinate in it. **Where you arrive is
the destination's business**: you come out at the fixture that leads back to
where you came from. A house's front door leads to its parent, so someone
coming in from the parent arrives at it. The town's plan knows which plot is
instance 3, so someone leaving house 3 arrives on its doorstep.

That needs the destination's plan and not its tiles, which is the second
thing a plan is for: answering a question about a region without building
it. It takes `25 48` out of `house.portals`, `14, 14` out of the dungeon, and
the stack of entrances out of the player.

A town numbers its plots as it lays them out. That gives the same numbers as
counting portals does today, for a reason that can be read.

### An upstairs

`planBuilding(site)` returns floors, and is cached like `getDungeonLayout`:

```ts
interface BuildingPlan {
  floors: FloorPlan[]; // floors[0] is at street level
}
```

A floor is a region. The stairs room has the same cell on both, and its
`stairs` fixture leads to the sibling above or below. With that, an upstairs
is the `staircase` furnisher, a rule for which rooms the second floor has,
and the eight stair tiles the art already has.

### Checks

A plan can be wrong in ways that are hard to see in tiles, so there is one
function that says what is wrong with one:

```ts
/** Everything wrong with a plan. Empty for a good one. */
function check(plan: RegionPlan): Problem[];
```

- Every space can be reached from every way in, through the doorways.
- Nothing stands in a doorway, and no two solid fixtures share a cell.
- Every portal is on floor that can be reached.

Structures get the same: the stairs down are in a room that is joined to the
level. The tests run it over a few thousand addresses, and the server can run
it on every plan it makes while in development.

This is where the rule about reachability lives. A furnisher asks its room
for free cells, and a doorway is never one, which is what
`STORAGE_ROOM_CLEAR_COLUMN` stands in for today. The flood of the finished
hitmap in `test/floorPlans.test.ts` stays as a check on the builder: that what
was built is what was planned.

### What it costs

- **More types, and more files.** Roughly a dozen small modules where there
  are five large ones. The entity system made the same trade.
- **Two representations.** A plan and the tiles built from it could drift
  apart. They cannot if `build` is the only thing that holds a canvas, which
  is a rule to keep and not something the compiler enforces.
- **A plan per cached region.** A few kilobytes each.
- **Keeping the snapshots through the rewrite is the expensive part.** A plan
  has to make the old code's dice rolls in the old code's order, and ask "is
  this cell free" in a way that agrees with "is this tile a 1". That is
  fiddly for buildings, and the shape it forces is thrown away one step
  later. It is still worth it: it is the only proof that a rewrite of 500
  lines of arithmetic changed nothing.
- **One day on which the whole world changes**, when the seeds are split.

## Migration

Each step lands on `master` by itself. "Identical" means the six files in
`test/golden/` are byte for byte what they are now.

Six snapshots are too few to rewrite a generator against. Every rewriting
step therefore keeps the old function beside the new one until a
**differential test** has run both over a few hundred addresses and found
them equal, and deletes the old one and the test in the same commit.

| #   | Step                                                                                                                    | Snapshots                                                                   | Why                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | Pin who lives in a region, in new files beside the six; add a house, a shop and a dungeon room that is not the entrance | identical; new files added                                                  | only tests change                               |
| 2   | Themes: every tile number gets a name                                                                                   | identical                                                                   | names for the same numbers                      |
| 3   | Canvas: areas, patterns, and the hitmap worked out from the tiles                                                       | identical                                                                   | the same cells, written another way             |
| 4   | Recipes and sites: one record per region type; `world.ts`; `Terrain` stops taking a `Region`                            | identical                                                                   | moves the switches, not what they choose        |
| 5   | Declared residents: recipes say who lives there, `Region` makes them                                                    | identical, and so are the new files from step 1                             | same dice, same order                           |
| 6   | Plan, then build: dungeon rooms                                                                                         | identical                                                                   | same dice, same order                           |
| 7   | Plan, then build: building interiors                                                                                    | identical                                                                   | same dice, same order; the long one             |
| 8   | Plan, then build: fields and towns                                                                                      | identical                                                                   | the spiral is kept; it returns plots            |
| 9   | Typed portals with arrivals                                                                                             | **portals change**; tiles and hitmap identical                              | targets are typed, `destX` and `destY` go       |
| 10  | Seeds that split by name                                                                                                | **all change but `field-plain-2-1`**                                        | every roll moves once; the plain field has none |
| 11  | An upstairs                                                                                                             | house and shop change if they rolled stairs; a new file for the floor above | stairs are drawn at last                        |
| 12  | Furnish the dungeon's special rooms                                                                                     | identical, as the snapshot is an entrance room; new files for the others    | new fixtures in rooms that had none             |
| 13  | Beds in bedrooms, chests in storage                                                                                     | **house changes**                                                           | houses lose the chests they got by accident     |
| 14  | People where they belong                                                                                                | identical; the residents' files change                                      | places, not tiles                               |
| 15  | Describe a region to whoever asks                                                                                       | identical                                                                   | reads the plan                                  |

Step 4 touches other files than 2 and 3, and can be done beside them, as can 7
beside 8. Steps 1 to 4 are candidate A in full, and a good place to stop and
look.

Step 10 goes before any new content on purpose. After it, a new fixture
changes its own room and nothing else.

`check` arrives with the plans, in steps 6 to 8. It fails on today's dungeon
levels, so "Some dungeon stairwells can't be reached on foot" is fixed before
step 6 or with it. That fix moves the stairs to another room of a level, and
the room in the dungeon snapshot is an entrance, so the snapshot should not
change.

## Proposed board items

In order. S is a few hours, M is one session, L is more than one.

1. **Pin populations and more regions before the generator moves** (S, no
   dependencies). Snapshot who is spawned where, and what chests and pots
   hold, into new files beside the existing six, which stay as they are. Add
   a second house and shop with instance numbers and a dungeon room that is
   not the entrance. Export `isTownPos` and `isDungeonPos` so the test stops
   copying them.
2. **Name every tile: themes for the three tilesets** (S, no dependencies).
   One module per tileset with a name for each tile and pattern. Replace
   every literal in `buildings.ts`, `dungeons.ts`, `towns.ts`, `regions.ts`
   and the tests. Fold in `FIELD` and the road tables. Snapshots identical.
3. **Canvas: areas, patterns and a hitmap that follows from the tiles** (M,
   after 2). A `Canvas` with sub-areas, frames, strips and stamps. Rewrite
   the drawing in `buildings.ts` and `dungeons.ts` with it, and work the
   hitmap out from each theme's walkable tiles. A differential test against
   the old drawing; snapshots identical.
4. **Region recipes: one record per region type** (M, no dependencies). A
   `RegionRecipe` registry replaces the five switches. `Terrain` takes a
   `Site` and not a `Region`. `world.ts` owns which fields are towns and
   dungeon entrances. Dungeon rooms outside their level are refused, not
   built. Breaks the import cycle between `terrain.ts` and `dungeons.ts`.
   Snapshots identical.
5. **Declare who lives in a region** (M, after 1 and 4). Recipes return
   residents, and chests and pots come from the generator's own list and not
   from a scan for tiles 58 and 59. Loot tables leave `Region`. Same dice in
   the same order, so the files from item 1 do not change.
6. **Plan, then build: dungeon rooms** (M, after 3 and 4). The smallest
   recipe, and so the one that introduces `RegionPlan`, `Space`, `Fixture`,
   `FIXTURES`, `build` and `check`. A room's type picks a list of furnishers,
   and a level is checked for rooms that cannot be reached. Needs "Some
   dungeon stairwells can't be reached on foot" fixed first, or does it.
   Differential test; snapshots identical.
7. **Plan, then build: building interiors** (L, after 6). `planBuilding`
   returns one floor of rooms and hallways. Rooms are lists of furnishers
   that ask the room for free cells. The three loops over the grid become
   one plan, with its doorways listed and checked. Differential test over
   several hundred buildings; snapshots identical.
8. **Plan, then build: fields and towns** (M, after 6; beside 7). The town
   spiral returns plots and roads and does not draw. Plots number their own
   buildings. The dungeon entrance is a stamp fixture. Ground levels are
   kept beside the tiles. Snapshots identical.
9. **Typed portals with arrivals** (M, after 7 and 8). `PortalTarget`
   replaces `".."`, `"."` and `":I"`. A traveller arrives at the fixture
   that leads back. `.portals` files become typed declarations checked at
   load. The player's stack of entrances goes. Portals in the snapshots
   change; tiles and hitmaps do not.
10. **Seeds that split by name** (S to write, M to review; after 5, 7 and
    8). Every region's seed comes from its whole address, and every room and
    decision takes a named child. Ends the shared streams, and furnishers
    stop copying the old order: doorways are kept clear by asking, and
    `STORAGE_ROOM_CLEAR_COLUMN` goes. Every snapshot but the plain field
    changes, once, and wants looking at in the browser.
11. **An upstairs** (M, after 9 and 10). A second floor in `BuildingPlan`,
    the `staircase` furnisher, and the stair tiles that are already in the
    art. Decide first how a floor is addressed (see the questions).
12. **Furnish the dungeon's special rooms** (M, after 10). Treasure, boss,
    mob drop and angel rooms get what their names say.
13. **Beds in bedrooms, chests in storage** (S, after 10). Gives `Bed` and
    `Storage` their own values. Settles the existing item "Confirm storage
    rooms should be bedrooms".
14. **People where they belong** (S, after 10). The shopkeeper behind the
    counter, a town's people inside the town. Settles the existing item
    "Confirm the shop population is intentional".
15. **Describe a region to whoever asks** (S to M, after 9; with "Structured
    messages"). A view of the plan with what is hidden left out, for
    AI-driven players, spectators and the level message.
16. **A broken chest should stop being a wall** (S, any time). Found on the
    way: the chest's hitmap bit outlives the chest. Needs a way to tell
    clients that the hitmap changed.

Two existing items are best done inside item 6, or just before it: "Guard the
dungeon stairwell against having no rooms" and "Some dungeon stairwells can't
be reached on foot". "Modular region and room generation" is this document.

## Open questions

1. **How is a floor addressed?** As a sibling, with `y` as the floor
   (`shop:0:1:3` is upstairs in shop 3), or as a child of the floor below,
   the way a dungeon's next level is a child of its stairwell room?
   _Recommended: a sibling._ A building is planned in one go, and its floors
   are parts of one thing, as a dungeon's rooms are. Coming back down then
   needs no memory of how you went up.
2. **Keep the snapshots identical through steps 6 to 8, or change the seeds
   as each recipe is rewritten?** The first is more work and leaves code that
   mimics the old order for one step. The second is quicker and has nothing
   to compare against. _Recommended: identical._ It is the only strong check
   there is.
3. **Is one day on which every town, building and dungeon changes
   acceptable?** _Recommended: yes, and soon_, while nobody depends on the
   world. It should not be promised to stay still after that until
   persistence needs it to.
4. **Are a chest's contents rolled in the plan, or when it is spawned?**
   _Recommended: in the plan._ Then nothing downstream of it has dice, and
   the plan is the whole truth about a region. What players and AI are shown
   is a view that leaves the contents out.
5. **Should the prefab files change format now?** The `.portals` files hold
   coordinates of other regions as strings, and item 9 has to replace them
   anyway. The `.tiles` and `.hitmap` files are the art's own layout.
   _Recommended: type the portals in item 9, and leave the other two until
   the art refresh_, which rewrites them regardless.
6. **Should walls be picked by a pass, the way ground and roads are?** Paint
   "wall" and "floor", and let a table choose corners from the neighbours.
   It would delete the hallway corner code outright, and may not reproduce
   today's tiles exactly. _Recommended: not yet._ Decide it with the art
   refresh, when the tiles change anyway.
7. **Do houses keep their chests?** Most have some, by an accident of two
   room types sharing a value. _Recommended: no._ Beds in bedrooms, and
   chests in shops and dungeons, where finding one means something.

## Deliberately left alone

- **The town spiral** (`towns.ts:87`). It is hard to read, and it works. Step
  8 changes what it returns and not how it decides.
- **Noise and rounding.** Rounding becomes a pass by being called from one.
- **Region ids as strings.** `Site` gives the generator a typed address, and
  the string stays at the edges. Replacing it everywhere belongs to
  "Structured messages".
- **The ether**, which has its own item.
