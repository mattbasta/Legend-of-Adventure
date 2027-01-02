# Mobile UI

What the game looks like, and how it is played, on a phone, and what of it the
desktop has too. The owner reviewed the design on 2027-01-01, and
[what they decided](#what-was-decided) is in.

**The design:**
[Legend of Adventure mobile UI](https://claude.ai/artifact/4rcUAtspwtG6BqrBPQptRw)
(private to the owner until they share it). The first board, "Playing (try it)",
works: walk, use, cycle and drop items, chat, and change the settings.

In short:

- **Upright**, the controls sit on an opaque deck below the scene, so thumbs
  only cover the game when the stick is used up there.
- **Sideways and on a tablet**, the same controls lie over the scene in the
  lower corners, at the same size.
- **The desktop** has the settings, the fading chat and the loading picture too. Its
  inventory is as it was.
- Everything that can be done has a button that can be seen. Nothing needs a
  gesture that the player has to find out about.
- The look comes from the brackets around the desktop's inventory slots: silver at
  rest, gold while pressed, dark when empty or off.

## The controls

| To                       | Do                                                       |
| ------------------------ | -------------------------------------------------------- |
| Walk, in 8 directions    | Put a thumb on the left and push. The stick comes to it  |
| Use what is in your hand | The big button. Gold while held, used on release         |
| Use another slot         | Tap it: used right away. Sliding off first cancels       |
| Cycle                    | The arrows at either end of the slots                    |
| Drop                     | The Drop button. One item, from the hand                 |
| Chat                     | The speech bubble, top right                             |
| Sound, music, mute       | The gear, top right. It turns into a speaker while muted |

- **The stick** has a base of 96 CSS pixels, and its knob reaches 16 past the
  edge when pushed all the way. The settings have a fixed pad of 120 for those
  who prefer one.
- **Health** is ten hearts, top left. Below 30 they jump, as on the desktop, and
  the edge of the scene turns red.
- **Typing** replaces the deck with the phone's keyboard. The text field sits
  right above it, with the log and the player above that.
- **Connection**: the same messages as on the desktop, with the controls dark. A
  new version gets a Reload button, everywhere. Sideways the controls make room
  for it.

Whether there are touch controls is up to `(pointer: coarse)` in `style.css`, and
nothing else: they are always made, and hidden where a mouse is what people use. A
tablet held sideways is as wide as a small laptop, so the width would not do.

## The chat log

The same on every page and every size. The log keeps ten messages, and a message
fades as a whole, however many lines it takes.

- Each place in the log has a **most** that it shows: 100% for the newest, 25%
  for the tenth, and even steps between. With `back` counted from the newest,
  that is `max = 1 - 0.75 * back / 9`.
- A message fades from that, by its age `t` in seconds:
  `t > 6 ? 0 : t < 1 ? max : lerp(1 - (t - 1) / 5, 0, max)`.
- **While the chat is open, everything is at 100%.** Closing it goes back to what
  the age says, so old messages are gone at once.

`chatLog.ts` sets the most, and an animation in `style.css` does the fading. It
goes on while the chat is open, where it does not show.

The newest message is always at the bottom, and the others keep their places
while they fade. Sideways, the log therefore sits above the stick, not below the
hearts. On a phone it takes at most 240 CSS pixels while closed, and scrolls
while open.

## Settings

Sound, music, mute, and loading your own sounds. It leaves the hearts in view,
because the game does not pause. Upright, the deck goes on working as well.

- **Sound** is everything that is not music: voices and ambience too.
- Both go from 0 to 10. **8 is where they start**, and how loud everything was
  before there were settings, so there is a little room above it.
- While there are sounds of your own, the button that loads them is **Reset**, and
  brings back the game's. The [sound editor](sound-system.md) makes such files.
- **Walk with** is for the stick and the pad, so it shows only where the touch
  controls do.
- The browser remembers all of it.

A gear in the top right opens it, on the desktop too, and the M key goes on muting.
Only one of the settings and the chat is open at a time. Escape closes either.

## Spectating

Spectators have the gear and the speech bubble, and no other controls. Their
settings have no "Walk with". The speech bubble turns gold and shows the whole
log at 100%, with no text field, until it is pressed again.

## Loading

Eight squares going round, with one of them gold. It is the same on every page,
with the message below it when there is one.

## Sizes

Every measure is a multiple of 6 CSS pixels. That is 3 art pixels at 24 per
tile, which is what the [pixel grid](pixel-grid.md) settled on, and 2 at 16. So
the layout holds with either. With 16, these need drawings of their own, which
the last board shows:

- Hearts come out 27 CSS pixels wide, not 18. Ten no longer fit beside the two
  buttons upright, and go in two rows of five.
- The brackets, icons and stick get coarser. The gear hardly reads as one.

The smallest button is 48 by 48 CSS pixels.

Labels and counts are Pixelify Sans at 22 CSS pixels, which is sharp at
densities 1, 1.5, 2 and 3. Chat is Pixel Operator at 24, which is sharp at
density 2 but not at 3, where 21⅓ or 32 would be.

In Pixelify Sans a 2 was hard to tell from an 8, and a 5 from an S or a 9. So the
copy in `www/fonts/` has a 2 with a flat bottom and a 5 with a flat top. The
boards still show the old ones.

Which layout is used depends on the size of the window, where there are touch
controls:

| Window                         | Layout                                              |
| ------------------------------ | --------------------------------------------------- |
| Up to 500 wide                 | The deck, a little tighter below 390 and 360        |
| Wider                          | Over the scene, with smaller slots up to 640        |
| At least 720 wide and 600 high | Over the scene, further from the edges, for tablets |

## What was decided

By the owner, on 2027-01-01:

1. **The floating stick**, with a smaller base that the knob reaches past.
2. **Tapping a slot uses the item right away**, like the keys 1 to 5.
3. **One font for labels.** The 2 was changed, not the font of the counts.
4. **The log fades**, on the desktop as well, as [above](#the-chat-log).
5. **Spectators get the settings and the chat button**, without a text field.
6. **The desktop gets the same settings**, without "Walk with" where there are no
   touch controls, **and the same loading picture**.

Left out: a mirrored layout for the left hand, and walking to where one taps,
which would need the client to find a path.

## Where it is

All of it is in `src/client/`, and the protocol knows nothing about it.

| File                            | What                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| `viewport.ts`                   | Keeps the game on the part of the window that can be seen, above the keyboard              |
| `stick.ts`                      | From where a thumb is to one of eight directions. Nothing but sums, so it has tests        |
| `heading.ts`                    | Where the player wants to go, by the keys or the stick. A portal lets go of both           |
| `touchControls.ts`              | The stick, the slots, the arrows, the hand and Drop                                        |
| `press.ts`                      | Buttons: gold while held, act when let go, and don't when slid off                         |
| `hearts.ts`, `heartFrames.ts`   | The ten hearts                                                                             |
| `itemArt.ts`                    | Where the picture of an item is, for the slots here and for the desktop's canvas           |
| `corner.ts`                     | The gear and the speech bubble                                                             |
| `panels.ts`                     | Which of the chat and the settings is open. `data-open` on `#game` says it to `style.css`  |
| `settingsPanel.ts`, `volume.ts` | The settings, and how loud things are. `settings.ts` is something else: it holds constants |
| `chat.ts`, `chatLog.ts`         | The text field, and the log                                                                |
| `connectionStatus.ts`           | The messages about the connection, and the Reload button                                   |

`www/style.css` has all of the layouts. The art is in `www/images/ui/`,
at half the size it shows at.

## Safari

Tried in the simulator, on an iPhone and an iPad with iOS 27. All of it works there, but
on a phone held sideways there is little room to type:

- The keyboard leaves about 46 CSS pixels. That is enough for the
  text field, and for nothing of the game or the log.
- With more than one tab open there are only 2 left, since the row of tabs takes
  the rest. The field is there, but cannot be seen. There is nothing a page can do
  about that.

## Not checked

- Anything in a real hand: whether thumbs reach, and how it feels.
- Android, other than as Chrome on a computer that pretends to be a phone.
- As an app on the home screen, which would also get rid of Safari's bars.
