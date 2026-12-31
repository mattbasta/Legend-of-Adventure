# Pixel grid design

How to draw the game so that every pixel of the art is the same whole number of
screen pixels, and nothing lies between two of them. This is a proposal: no
drawing code has changed, and the [last section](#what-the-owner-has-to-decide)
lists what has to be decided first.

In short:

- The art has **four** pixel sizes on screen today, and none is a whole number
  except by accident. On a high-density display the browser also blurs it all.
- Recommended: a grid of **32 art pixels per tile**. Nothing has to be redrawn
  for it. Characters, chests, pots and dungeons are already drawn at that size;
  fields and interiors are 16-pixel art and are doubled until the art refresh.
- The scene is drawn into a small canvas, one canvas pixel per art pixel, which
  the browser enlarges by a whole number. A prototype did this with every pixel
  exact at five display densities.
- Do the server-side renderer first, as planned, but settle the grid before it
  starts, so that the shared scene is described in art pixels from the outset.

An **art pixel** is one pixel of the grid. A **device pixel** is one of the
display. The **density** is `devicePixelRatio`: device pixels per CSS pixel.

## What is off the grid today

Measured at commit `fb81730`, by logging every draw call and by comparing
captures from Chrome at emulated densities of 1, 1.5 and 2.

![Today, enlarged: at density 1 on the left, at density 2 on the right](pixel-grid/today.png)

### Four pixel sizes

A tile is drawn 50 CSS pixels wide, whatever the art:

| Art                                         | Pixels per tile | CSS pixels per art pixel | Seen as           |
| ------------------------------------------- | --------------- | ------------------------ | ----------------- |
| Fields and interiors                        | 16              | 3.125                    | 14 of 3, 2 of 4   |
| Dungeon tiles, characters, chests, pots     | 32              | 1.5625                   | 14 of 1, 18 of 2  |
| Items on the ground                         | about 50        | about 1                  | half the size     |
| Items in the inventory (first slot, others) | -               | 2.5 and 2                | mixed in slot one |

So it is not simply "16-pixel terrain, 32-pixel characters": `dungeons.png` is
160 pixels wide with five tiles to a row, which makes it 32-pixel art too.

Some art does not fit its own frame either:

- `old_woman1.png` and `old_woman2.png` have frames 30 pixels wide, stretched
  to 32. `sheep.png` is 127 pixels high, so its frames are 31.75.
- The server cuts items out of their sheet at 22.5 by 22.5 pixels
  (`width * 50` in `src/entities/item.ts`), though the cells are 24. That loses
  the edge of the picture, and is the one place where the server knows how
  large the client draws a tile.

### Blur on high-density displays

The canvas has the window's size in CSS pixels, so the browser enlarges it. The
CSS meant to keep that sharp ends, for Chrome, in
`image-rendering: -webkit-optimize-contrast`, which smooths. In one patch of
terrain, 54 colors became 1,074 at density 2 and 954 at density 1.5.

With `image-rendering: pixelated` instead, density 2 is exact: 54 colors, and
every CSS pixel a clean block of four. **That is a one-line fix worth making
now**, whatever happens to the rest. Density 1.5 stays uneven until the grid.

### Positions between pixels

| What                         | Where                      | Today                                                                         |
| ---------------------------- | -------------------------- | ----------------------------------------------------------------------------- |
| Camera, and terrain with it  | `level.ts`                 | Whole CSS pixels, which is a third of a terrain pixel                         |
| Entities                     | `entities.ts` `drawAll`    | Any fraction: the player is drawn at 640.25, 640.5, 640.75 while walking      |
| Hover, bounce, shake, flight | `entitymovement.ts`        | Any fraction, up to 10 CSS pixels                                             |
| Particles                    | `particles.ts`             | Any fraction, in squares of 4 or 5 CSS pixels                                 |
| Nametags                     | `entities.ts` `drawAll`    | Any fraction, 30px text, a shadow 2 pixels off                                |
| Health, items, counts        | `playerStatsOverlay.ts`    | Own canvas in CSS pixels; low hearts jump by fractions; the last heart is cut |
| Chat                         | `style.css`                | 25px and 20px text over the page                                              |
| Potion effects               | `effects.ts`, `drawing.ts` | Harmless: `flip` mirrors the canvas, the others only change colors            |
| Debug crosses and labels     | `drawing.ts`               | Smooth diagonal lines, drawn into the terrain                                 |

There is no hit flash; a hit shows as particles. `/spectate/EID` has the same
faults, since it uses the same modules, but has no inventory.

The debug crosses are on for everybody: `show_hitmap` is `true` in
`settings.ts`, so every solid tile has a red cross and every door its region's
name. The pictures here leave them out. Turning it off is another one-line fix.

### Motion

Whoever walks moves in steps of 30 ms, and a 60 Hz display shows a frame every
16.7 ms. In the prototype, at 32 art pixels per tile, the camera stood still in
34 of 77 frames and jumped 7 or 8 art pixels in the rest. This is unevenness of
its own, and larger than anything rounding adds.

## Decision 1: art pixels per tile

![Today on the left, 32 art pixels per tile on the right](pixel-grid/options.png)

Above: today, and the recommendation. Below: 16 art pixels per tile, first with
the characters shrunk to fit and then at their own size. All from the prototype
at density 1, except today's.

![16 art pixels per tile, with small and with large characters](pixel-grid/options-16.png)

|                            | **32, terrain doubled** (recommended)                  | 16, characters redrawn                        | 16, characters two tiles tall                          |
| -------------------------- | ------------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------ |
| Has to be redrawn first    | Nothing                                                | Everything but fields and interiors           | Dungeons, or dungeons and characters disagree          |
| Looks                      | As today, but sharp; terrain chunkier than people      | Coarse and consistent; faces are a few pixels | People and chests tower over doors, which are one tile |
| Smallest step of anything  | 1/32 tile                                              | 1/16 tile                                     | 1/16 tile                                              |
| Slowest walker (villagers) | 24 steps a second                                      | 12 a second, visibly jerky                    | 12 a second                                            |
| Sizes to choose from       | Tiles of 32, 64, 96… device pixels                     | 16, 32, 48, 64…: finer                        | As the column before                                   |
| Later art refresh          | 32-pixel terrain can replace doubled sheets one by one | Characters first, then palettes               | Characters or the world's proportions have to change   |

The first is a true grid from the first day, though until the refresh a terrain
pixel covers four squares of it. That is the honest cost: **the grid is uniform
at once, the level of detail only once the terrain is redrawn.** Keeping both
sizes, with characters on half pixels of a 16-pixel grid, is the same picture
under another name.

What there is to draw, counting frames that are not blank:

| Sheets                                                   | Frames | 32 per tile          | 16 per tile |
| -------------------------------------------------------- | ------ | -------------------- | ----------- |
| 17 characters in use, 12 frames each                     | 204    | keep; mend 3 sheets  | redraw      |
| `dungeons.png`                                           | 18     | keep                 | redraw      |
| `chest.png`, `pots.png`                                  | 1 + 3  | keep                 | redraw      |
| `items.png`, 24-pixel cells                              | 35     | keep                 | redraw      |
| `default.png` (fields and towns)                         | 152    | double, redraw later | keep        |
| `interiors.png`                                          | 73     | double, redraw later | keep        |
| 7 character sheets nothing loads, and `fallen_angel.png` | -      | -                    | -           |

"Mend" is padding `old_woman1`, `old_woman2` and `sheep` to whole frames. Items
would be drawn at their full 24 pixels, three quarters of a tile, where today
they are just under half. They stay the same size to pick up.

## Decision 2: how large, and what happens between sizes

An art pixel has to be a whole number of device pixels, so a tile cannot be 50
CSS pixels everywhere any more. Recommended: **the whole number that comes
closest to today's size**, from the density alone.

```
scale = max(1, round(50 * density / 32))      device pixels per art pixel
```

The window then decides only how much of the world shows, as now:

| Window (CSS pixels)      | Tiles today | At 32 per tile        | At 16 per tile        |
| ------------------------ | ----------- | --------------------- | --------------------- |
| 1280 × 720, density 1    | 25.6 × 14.4 | 20.0 × 11.3 (scale 2) | 26.7 × 15.0 (scale 3) |
| 1920 × 1080, density 1   | 38.4 × 21.6 | 30.0 × 16.9 (scale 2) | 40.0 × 22.5 (scale 3) |
| 2560 × 1440, density 1   | 51.2 × 28.8 | 40.0 × 22.5 (scale 2) | 53.3 × 30.0 (scale 3) |
| 1536 × 864, density 1.25 | 30.7 × 17.3 | 30.0 × 16.9 (scale 2) | 30.0 × 16.9 (scale 4) |
| 2560 × 1440, density 1.5 | 51.2 × 28.8 | 60.0 × 33.8 (scale 2) | 48.0 × 27.0 (scale 5) |
| 1440 × 900, density 2    | 28.8 × 18.0 | 30.0 × 18.8 (scale 3) | 30.0 × 18.8 (scale 6) |
| 390 × 844, density 3     | 7.8 × 16.9  | 7.3 × 15.8 (scale 5)  | 8.1 × 17.6 (scale 9)  |

On a high-density display that is almost exactly today's view. **At density 1
tiles grow from 50 to 64 pixels, and about 40% less of the world shows.** The
only alternative there is 32, which is tiny.

- **Between steps, show more world.** The canvas is `ceil(window / scale)` art
  pixels, and what sticks out at the right and bottom is cut off by the window.
  Nothing jumps while resizing, and there are no bars.
- _Rejected:_ a fixed number of tiles, with the scale taken from the window.
  The picture would jump between scales while resizing, and in between there
  would have to be bars.
- _Possible later:_ let the player choose one step larger or smaller.

The server assumes nothing about the size of anybody's view: it sends whole
regions. The nearest thing in the client is chat, heard from 10 tiles away, and
sounds, from 25.

## Decision 3: motion

**World positions stay fractional**, on the server, in collision and in
messages. Only drawing rounds, by two rules:

1. An entity is drawn at its position times 32, rounded.
2. The camera is worked out from the **rounded** position of whoever it follows.

The second rule matters. Measured in the prototype while walking:

|                                       | Player on screen                                   | Camera, per frame at 60 Hz    |
| ------------------------------------- | -------------------------------------------------- | ----------------------------- |
| Camera and player rounded separately  | Flips between two columns: 45 frames one, 34 other | 0, 7 or 8 art pixels          |
| Camera from the rounded player        | Never moves, also diagonally                       | 0, 7 or 8 art pixels          |
| The same, and drawn between the steps | Never moves                                        | 3, 4 or 5, and never standing |

The last row draws each entity between where it was a step ago and where it is
now. It shows the game up to 30 ms late, and turns the largest unevenness there
is into one art pixel. Recommended, as a step of its own: it works without the
grid too, but on the grid stutter is easier to see.

The offsets of hovering, bouncing, shaking and flying items are rounded too. At
32 per tile a bounce is three art pixels high, which is still a bounce.

## Decision 4: text, particles and the inventory

- **Particles: on the grid**, as squares of 3 art pixels.
- **Nametags: on the grid**, one font pixel to one art pixel. They belong to
  the scene, move with it, and an AI player has to be able to read them.
- **Chat, its input and messages: above the grid**, as page text. They need
  selection, input and wrapping. Their size should be a whole multiple of the
  size the font was designed at, counted in _device_ pixels.
- **Inventory and hearts: a canvas of their own**, also in whole device pixels.
  The frames were drawn for scale 1 and the items for scale 2, so on the scene's
  grid they would come out twice as large. Put them on it in the art refresh.

**A pixel font alone does not give crisp nametags.** `fillText` smooths: of the
pixels it drew for "Trader Alfred" in VT323 at 16px, 321 of 452 were partly
transparent. The bundled font should also be baked into a small sheet of glyphs
and drawn like any other sprite. The server needs that anyway, since Node cannot
draw text at all.

For the font swap: choose a font with a design size of 8 to 10 pixels, so that
names on the grid stay about as large as now (30 CSS pixels a line), and keep
sizes to whole multiples of it. If they are named in one place, the grid only
has to change that place.

## How it would work

```
world (tiles, fractional) ── scene ──▶ [sheet, source rect, x, y] in art pixels, in order
                                          │
                        ┌─────────────────┴──────────────────┐
                  browser painter                      server painter
         canvas, 1 pixel per art pixel              array of pixels ──▶ PNG
         enlarged by CSS, whole number
```

- **The scene** is a pure function of the level, the entities, the camera and
  the time. All rounding happens in it, once, for both painters. It names
  rectangles of sheets, so the canvas each entity has today goes away.
- **The browser** sets the canvas to the size in art pixels and its CSS size to
  `art pixels * scale / density`, with `image-rendering: pixelated`. A second,
  larger canvas is not needed. In the prototype no block of the scene was uneven at
  densities 1, 1.25, 1.5, 2 and 3, in windows with odd sizes too.
- **Resizing** stays as it is: `draw` alone sets the size of the canvas, right
  before painting it (`canvasSize.ts`, `frameLoop.ts`), and now its CSS size in
  the same breath. In 60 resizes in a row the canvas was never blank after a
  frame. The density can also change without the window's size, when it moves to
  another display, and has to be watched for.

### What this means for the server-side renderer

At art resolution nothing is scaled, so painting is copying pixels, and **needs
no canvas library**. A throwaway script in plain Node painted a 640 × 400 town
with 32 sprites in 0.9 ms, and took 10 ms to write the PNG. It drew no text and
no transparency.

At today's 50 pixels per tile it would have to reproduce how a browser samples
3.125 pixels at fractional positions, and could never match it exactly. So the
renderer should work at art resolution from the start, even before the browser
does. Its image, 20 by 12.5 tiles at that size, is what an AI player would be
shown; enlarging it by a whole number is cheap if models read that better.

### What this means for the art refresh

- Sheets can be replaced one at a time: the size of a tile in a tileset already
  follows from its width (`redrawTerrain`), so a 160-pixel `default.png` would
  simply not be doubled.
- With no smoothing and no scaling, the colors on screen are the colors in the
  sheets, so a limited palette holds and a test can check it. Today
  `default.png` has 1,192 colors, `chest.png` 496, and `zombie.png` 1,544 with
  soft edges, against 8 to 39 for the other characters in use.

## What pins it

1. **Unit tests** of the arithmetic, in `test/`: the scale for each density,
   canvas sizes for odd windows, rounding, and that a followed player never
   moves on screen however it walks.
2. **Golden images** of a few scenes from the server painter: a town, a house, a
   dungeon, a crowd with nametags. They compare pixels, not files, and run in
   `npm test`, so in CI as it is, without a browser. As with terrain, a change
   is reviewed before it is accepted.
3. **A line in `test/SMOKE.md`** for what only a browser can show: a screenshot
   in which every block of `scale` by `scale` pixels has one color.

A browser in CI is not worth its upkeep for the few lines that would be left.

## Order of work

Keep the planned order, the renderer before the grid, with one change: **decide
the art pixels per tile first**. Otherwise the scene is described in units of 50
to a tile and has to be redone.

1. The two one-line fixes: `pixelated`, and the debug crosses. Any time.
2. The font swap, also baked into a sheet of glyphs.
3. The shared scene, in art pixels, and the server painter with its golden
   images. The browser goes on at 50 per tile by scaling what it is given.
4. The grid in the browser: the small canvas, the scale, particles, nametags.
   Mend the three sheets and send whole cells for items, which changes a value
   in a message and a test in `item.test.ts`.
5. Drawing between steps.
6. The inventory in whole device pixels, and the art refresh.

If the renderer were to wait, 4 could go before 3 at the price of touching
`drawing.ts` and `entities.ts` twice. Nothing found here calls for it.

Found on the way, and best fixed in 3: an entity vanishes as soon as its left
edge leaves the screen, while the rest of it should still show (`drawAll`; from
reading the code).

## What was not checked

- Firefox and Safari, and a real high-density display. All densities were
  emulated in Chrome.
- Dragging a window's edge by hand, or moving it to another display. Resizing
  was simulated.
- How an AI model copes with an image this small.
- How fast the prototype draws on slow machines. It draws far fewer pixels than
  today.

## What the owner has to decide

1. **Art pixels per tile.** Recommended: 32, with fields and interiors doubled
   until they are redrawn. This one blocks the renderer.
2. **The view at density 1.** Is it fine that tiles grow from 50 to 64 pixels,
   and about 40% less of the world shows? Recommended: yes.
3. **Text.** Nametags on the grid, chat above it? Recommended: yes.
4. **Drawing between steps**, for smooth walking, up to 30 ms late?
   Recommended: yes.
5. **The two one-line fixes now**, ahead of the rest? Recommended: yes.
