# Pixel grid design

How to draw the game so that every pixel of the art is the same whole number of
screen pixels, and nothing lies between two of them. The owner has
[decided](#what-was-decided) how, on 2026-12-31. Of all this, the two one-line
fixes and the [server-side renderer](#the-renderer-as-built) are built. The
browser still draws the old way.

In short:

- The art has **four** pixel sizes on screen today, and none is a whole number
  except by accident. On a high-density display the browser also blurred it all.
- The grid has **24 art pixels per tile**. All the art is going to be replaced,
  so the number was chosen for the screen and not for the old sheets. A tile
  comes out 48 CSS pixels wide on most displays, against 50 today.
- The scene is drawn into a small canvas, one canvas pixel per art pixel, which
  the browser enlarges by a whole number. A prototype did this with every pixel
  exact at five display densities.
- The server-side renderer comes first, as planned, and describes the scene in
  art pixels from the outset.

An **art pixel** is one pixel of the grid. A **device pixel** is one of the
display. The **density** is `devicePixelRatio`: device pixels per CSS pixel.

## What is off the grid today

Measured at commit `fb81730`, before the two fixes and the new fonts, by logging
every draw call and by comparing captures from Chrome at emulated densities of 1,
1.5 and 2.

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
CSS meant to keep that sharp ended, for Chrome, in
`image-rendering: -webkit-optimize-contrast`, which smooths. In one patch of
terrain, 54 colors became 1,074 at density 2 and 954 at density 1.5.

**Fixed:** it is `image-rendering: pixelated` now, and density 2 is exact, every
CSS pixel a clean block of four. Density 1.5 stays uneven until the grid.

### Positions between pixels

| What                         | Where                      | Today                                                                         |
| ---------------------------- | -------------------------- | ----------------------------------------------------------------------------- |
| Camera, and terrain with it  | `level.ts`                 | Whole CSS pixels, which is a third of a terrain pixel                         |
| Entities                     | `entities.ts` `drawAll`    | Any fraction: the player is drawn at 640.25, 640.5, 640.75 while walking      |
| Hover, bounce, shake, flight | `entitymovement.ts`        | Any fraction, up to 10 CSS pixels                                             |
| Particles                    | `particles.ts`             | Any fraction, in squares of 4 or 5 CSS pixels                                 |
| Nametags                     | `entities.ts` `drawAll`    | Any fraction; whole CSS pixels since the new fonts                            |
| Health, items, counts        | `playerStatsOverlay.ts`    | Own canvas in CSS pixels; low hearts jump by fractions; the last heart is cut |
| Chat                         | `style.css`                | Text over the page, 32px since the new fonts                                  |
| Potion effects               | `effects.ts`, `drawing.ts` | Harmless: `flip` mirrors the canvas, the others only change colors            |
| Debug crosses and labels     | `drawing.ts`               | Smooth diagonal lines, drawn into the terrain                                 |

There is no hit flash; a hit shows as particles. `/spectate/EID` has the same
faults, since it uses the same modules, but has no inventory.

The debug crosses were on for everybody: `show_hitmap` was `true` in
`settings.ts`, so every solid tile had a red cross and every door its region's
name. **Fixed:** it is `false` now. The pictures here leave them out.

### Motion

Whoever walks moves in steps of 30 ms, and a 60 Hz display shows a frame every
16.7 ms. In the prototype, at 32 art pixels per tile, the camera stood still in
34 of 77 frames and jumped 7 or 8 art pixels in the rest. This is unevenness of
its own, and larger than anything rounding adds.

## Decision 1: art pixels per tile

**24.** The proposal said 32, because most of the old art could stay. With all of
it going, what counts is how a number falls on real displays, how much detail it
leaves, and how evenly things move:

|                               | 16                     | 20               | **24**                    | 25     | 28           | 32                    |
| ----------------------------- | ---------------------- | ---------------- | ------------------------- | ------ | ------------ | --------------------- |
| Tile at density 1, CSS pixels | 48                     | 60               | **48**                    | 50     | 56           | 64                    |
| At 1.25                       | 51.2                   | 48               | **57.6**                  | 60     | 44.8         | 51.2                  |
| At 1.5                        | 53.3                   | 53.3             | **48**                    | 50     | 56           | 42.7                  |
| At 2                          | 48                     | 50               | **48**                    | 50     | 56           | 48                    |
| At 3                          | 48                     | 53.3             | **48**                    | 50     | 46.7         | 53.3                  |
| Player, per frame at 60 Hz    | 2                      | 2.5              | **3**                     | 3.125  | 3.5          | 4                     |
| Splits evenly into            | halves, quarters       | halves, quarters | **halves, thirds, to 12** | fifths | halves, 7ths | halves, quarters      |
| Detail                        | Faces are a few pixels | Little more      | **Room for faces, gear**  | As 24  | As 32        | The most, and to draw |

- **24 against 32:** almost today's view of the world at density 1, where 32
  shows about 40% less of it, and 576 pixels to draw in a tile instead of 1,024.
- **24 against 25:** 25 gives exactly today's size, but half a tile is not a
  whole number of pixels. Two pixels of CSS are not worth that.
- **24 against 16:** 16 is the steadiest across displays. It is also the
  coarsest: the slowest villager moves in 12 visible steps a second, against 18.
- **Density 1.25 is the weak spot** of 24: tiles are 57.6 pixels, and 25% less
  of the world shows than today.

![Today, 24 per tile and 32 per tile, all with the old art](pixel-grid/options.png)

Above: today, 24 and 32, from the prototype at density 1. All three show the old
art, which at 24 is squeezed or stretched to fit. The new art will not look like
the middle picture; only its size and position will.

## Decision 2: how large, and what happens between sizes

An art pixel has to be a whole number of device pixels, so a tile cannot be 50
CSS pixels everywhere any more. It gets **the whole number that comes closest to
today's size**, from the density alone.

```
scale = max(1, round(50 * density / 24))      device pixels per art pixel
```

The window then decides only how much of the world shows, as now:

| Window (CSS pixels)      | Tiles today | At 24 per tile        |
| ------------------------ | ----------- | --------------------- |
| 1280 × 720, density 1    | 25.6 × 14.4 | 26.7 × 15.0 (scale 2) |
| 1920 × 1080, density 1   | 38.4 × 21.6 | 40.0 × 22.5 (scale 2) |
| 2560 × 1440, density 1   | 51.2 × 28.8 | 53.3 × 30.0 (scale 2) |
| 1536 × 864, density 1.25 | 30.7 × 17.3 | 26.7 × 15.0 (scale 3) |
| 2560 × 1440, density 1.5 | 51.2 × 28.8 | 53.3 × 30.0 (scale 3) |
| 1440 × 900, density 2    | 28.8 × 18.0 | 30.0 × 18.8 (scale 4) |
| 390 × 844, density 3     | 7.8 × 16.9  | 8.1 × 17.6 (scale 6)  |

Except at density 1.25, that is today's view and about 9% more.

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

1. An entity is drawn at its position times 24, rounded.
2. The camera is worked out from the **rounded** position of whoever it follows.

The second rule matters. Measured in the prototype while walking, at 32 per
tile:

|                                       | Player on screen                                   | Camera, per frame at 60 Hz    |
| ------------------------------------- | -------------------------------------------------- | ----------------------------- |
| Camera and player rounded separately  | Flips between two columns: 45 frames one, 34 other | 0, 7 or 8 art pixels          |
| Camera from the rounded player        | Never moves, also diagonally                       | 0, 7 or 8 art pixels          |
| The same, and drawn between the steps | Never moves                                        | 3, 4 or 5, and never standing |

The last row draws each entity between where it was a step ago and where it is
now. It shows the game up to 30 ms late, and turns the largest unevenness there
is into one art pixel at most. It is a step of its own: it works without the grid
too, but on the grid stutter is easier to see.

At 24 per tile the player covers exactly 3 art pixels in a frame at 60 Hz. In 7
of 8 walks the camera moved 3 pixels in every single frame. In the eighth it
wavered between 2, 3 and 4, since the position happened to sit right on the edge
of rounding. (At 32, 5 of 8 walks were even; at 20, none, because 2.5 cannot be.)
Whoever builds this step should see whether steadier frame times cure that.

The offsets of hovering, bouncing, shaking and flying items are rounded too. A
sheep's bounce is two art pixels high, which is still a bounce.

## Decision 4: text, particles and the inventory

- **Particles: on the grid**, as squares of 2 art pixels.
- **Nametags: on the grid**, one font pixel to one art pixel. They belong to
  the scene, move with it, and an AI player has to be able to read them.
- **Chat, its input and messages: above the grid**, as page text. They need
  selection, input and wrapping. Their size should be a whole multiple of the
  size the font was drawn at, counted in _device_ pixels.
- **Inventory and hearts: a canvas of their own**, also in whole device pixels.
  The old frames were drawn for scale 1 and the items for scale 2, so on the
  scene's grid they would come out twice as large. New ones can be drawn for it.

The fonts are in place. Names use Pixelify Sans, drawn at 11 pixels, which on the
grid is 22 CSS pixels at densities 1, 1.5, 2 and 3: the size they have now.
`labelFont.ts` is the one place that names it.

**A pixel font alone does not give crisp nametags.** `fillText` smooths: of the
pixels it drew for "Trader Alfred" at 11px, 302 of 370 were partly transparent,
and at 22px 733 of 1,175. The font should also be baked into a small sheet of
glyphs and drawn like any other sprite. The server needs that anyway, since Node
cannot draw text at all.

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
  larger canvas is not needed. In the prototype, at 24 and at 32 per tile, no
  block of the scene was uneven at densities 1, 1.25, 1.5, 2 and 3, in windows
  with odd sizes too, but for those that the window's edge cuts.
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
does. An image of that size, 26.7 by 16.7 tiles, is what somebody sees in a
window of 1280 × 800, and what an AI player could be shown; enlarging it by a whole number is cheap if models read that better.

### The renderer as built

```bash
node scripts/renderRegion.ts overworld,field:0:0 --at 50,50 --size 27x17 > out.png
```

| Where                     | What                                                               |
| ------------------------- | ------------------------------------------------------------------ |
| `src/shared/sheets.ts`    | Every sheet: its file, its layout, and whether it is old           |
| `src/shared/scene.ts`     | `viewAround` is the camera, `paintScene` says what to paint        |
| `src/shared/glyphs.ts`    | Text, from a sheet of glyphs                                       |
| `src/stills/`             | The server's half: reads the art, paints, writes PNG files         |
| `test/golden/stills/`     | What four scenes look like, painted from sheets made for the tests |
| `scripts/bakeGlyphs.html` | Makes the sheet of glyphs, in a browser                            |

`src/shared/` is type checked with the browser's settings and the server's, so
nothing in there can use what only one of them has.

- **PNG files need no package.** Node has the compression. What is left is about
  200 lines, for the three kinds of PNG that our art comes in.
- **Old sheets are resampled in memory** when they are loaded, each pixel taking
  the color of the one in its place. To replace one, put the new file in place
  and take its `resampledTo` out of `sheets.ts`. It is then drawn as large as it
  is, and refused if it is not a whole number of frames.
- **Names are in Pixelify Sans**, as in the browser. Every letter snapped to the
  grid without a doubtful pixel, but for a few in the R. The font makes it hard to
  tell a B from a G, at this size and in the browser alike. A 5 looked like a 9 and
  a 2 like an 8, until both were redrawn in our copy of the font.
- **Coordinates have digits of their own** (`digits.png`), from before that. The
  script draws them with `--coordinates`, and nobody else sees them.
- **Left out:** particles, the flight of an item that was just thrown, and the
  effects of potions. Hovering, bouncing, shaking and steps depend on the time
  that `paintScene` is given, and are the same for everybody at the same time.
  The browser starts them when it first hears of an entity, so step 4 will have
  to pass that on.

At 27 by 17 tiles, a town with 42 entities takes 3 ms to paint and 4.5 ms to
compress, on an M-series Mac. Loading the art takes 40 ms, once.

After an intentional change, regenerate the golden images and look at each one:

```bash
UPDATE_STILLS=1 npm test
```

### What this means for the art refresh

Every sheet gets replaced, 486 frames in all if the game keeps what it has:

| Sheets                               | Frames | Size at 24 per tile                    |
| ------------------------------------ | ------ | -------------------------------------- |
| 17 characters in use, 12 frames each | 204    | 24 wide or more, any height            |
| `default.png` (fields and towns)     | 152    | 24 × 24, five to a row: 120 wide       |
| `interiors.png`                      | 73     | The same                               |
| `dungeons.png`                       | 18     | The same                               |
| `items.png`                          | 35     | To choose; 16 × 16 is a sensible start |
| `chest.png`, `pots.png`              | 1 + 3  | 24 × 24                                |

Seven more character sheets are never loaded, and nothing on the server uses
`fallen_angel.png`. They need no replacement.

- **A character need not fill a square tile.** Today a picture is stretched to
  the size of the entity's hit box. The scene should take the picture's size from
  its sheet and stand it on the bottom of the hit box, so that a person can be 24
  wide and 32 high without changing what they bump into.
- **Sheets are replaced one at a time.** Until its turn comes, each old sheet is
  resampled to 24 per tile when it is loaded. That looks rough, as above, but it
  keeps scaling out of both painters, and the grid is whole from the first day.
- **Colors on screen are the colors in the sheets**, with no smoothing and no
  scaling, so a limited palette holds and a test can check it. Today
  `default.png` has 1,192 colors, `chest.png` 496, and `zombie.png` 1,544 with
  soft edges, against 8 to 39 for the other characters in use.

## What pins it

1. **Unit tests** of the arithmetic, in `test/`: the scale for each density,
   canvas sizes for odd windows, rounding, and that a followed player never
   moves on screen however it walks.
2. **The sheets**: each one's size is a whole number of frames, and its colors
   are those of its palette once it has one.
3. **Golden images** of a few scenes from the server painter: a town, a house, a
   dungeon, a crowd with nametags. They compare pixels, not files, and run in
   `npm test`, so in CI as it is, without a browser. As with terrain, a change
   is reviewed before it is accepted. They are painted from small sheets made for
   the tests, or every new piece of art would change them.
4. **A line in `test/SMOKE.md`** for what only a browser can show: a screenshot
   in which every block of `scale` by `scale` pixels has one color.

A browser in CI is not worth its upkeep for the few lines that would be left.

## Order of work

The renderer comes before the grid, as planned:

1. ~~The two one-line fixes: `pixelated`, and the debug crosses.~~ Done.
2. ~~The font swap.~~ Done, but for the sheet of glyphs, which belongs to 3.
3. ~~The shared scene, in art pixels, the old sheets resampled to 24, and the
   server painter with its golden images. The browser goes on as it is.~~ Done.
4. The grid in the browser: it paints the same scene into the small canvas, with
   the scale, particles and nametags. Send whole cells for items, which changes a
   value in a message and a test in `item.test.ts`.
5. Drawing between steps.
6. The inventory in whole device pixels.

New art can arrive at any time once 3 is done, one sheet after another. Drawn
earlier, it only has to be 24 pixels to a tile.

Found on the way: an entity vanishes as soon as its left edge leaves the screen,
while the rest of it should still show (`drawAll`; from reading the code). The
shared scene does not do that, so 4 fixes it in the browser.

## What was not checked

- Firefox and Safari, and a real high-density display. All densities were
  emulated in Chrome.
- Dragging a window's edge by hand, or moving it to another display. Resizing
  was simulated.
- How an AI model copes with an image this small.
- What new art looks like at 24 per tile. Only the old art, resampled, was seen.
- How fast the prototype draws on slow machines. It draws far fewer pixels than
  today.

## What was decided

By the owner, on 2026-12-31:

1. **Art pixels per tile.** The proposal was 32. Since the owner expects to
   replace pretty much all of the art, and has no attachment to multiples of 16
   or powers of two, the number was left open for a better one. It is 24.
2. **The view may change** with the size of a tile. At 24 it hardly does, except
   at density 1.25.
3. **Text:** nametags on the grid, chat above it.
4. **Drawing between steps**, for smooth walking, up to 30 ms late: yes.
5. **The two one-line fixes now**, ahead of the rest: yes, and done.
