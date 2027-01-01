# Mobile UI design

What the game looks like, and how it is played, on a phone, and what of it the
desktop gets too. This is a design: nothing of it is built. The owner reviewed
the first round on 2027-01-01, and [what they decided](#what-was-decided) is in.

**The design:**
[Legend of Adventure mobile UI](https://claude.ai/artifact/4rcUAtspwtG6BqrBPQptRw)
(private to the owner until they share it). The first board, "Playing (try it)",
works: walk, use, cycle and drop items, chat, and change the settings.

Today nothing in the game answers to touch but the chat's text field, and there
is no way to open that without a keyboard.

In short:

- **Upright**, the controls sit on an opaque deck below the scene, so thumbs
  only cover the game when the stick is used up there.
- **Sideways and on a tablet**, the same controls lie over the scene in the
  lower corners, at the same size.
- **The desktop** gets the settings, the fading chat and the loading picture. Its
  inventory stays as it is.
- Everything that can be done has a button that can be seen. Nothing needs a
  gesture that the player has to find out about.
- The look comes from the brackets around today's inventory slots: silver at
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
- **Health** is ten hearts, top left. Below 30 they jump, as today, and the edge
  of the scene turns red.
- **Typing** replaces the deck with the phone's keyboard. The text field sits
  right above it, with the log and the player above that.
- **Connection**: the same messages as today, with the controls dark. A new
  version gets a Reload button.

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

This replaces the rules in `style.css` that dim the first three lines, and the
limit in `chatLog.ts`, which lets eleven through.

The newest message is always at the bottom, and the others keep their places
while they fade. Sideways, the log therefore sits above the stick, not below the
hearts. On a phone it takes at most 240 CSS pixels while closed, and scrolls
while open.

## Settings

Sound, music, mute, and loading your own sounds. It leaves the hearts in view,
because the game does not pause. Upright, the deck goes on working as well.

"Walk with" is for the stick and the pad, so it shows only where the touch
controls do. One test should decide both. The best one is probably
`(pointer: coarse)` and not the width: a tablet held sideways is as wide as a
small laptop.

On the desktop a gear in the top right opens it, and the M key goes on muting.

## Spectating

Spectators get the gear and the speech bubble, and no other controls. Their
settings have no "Walk with". The speech bubble turns gold and shows the whole
log at 100%, with no text field, until it is pressed again.

## Loading

Eight squares going round, with one of them gold, in place of
`ajax-loader.gif`. It is the same on every page, with the message below it when
there is one.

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

## What building it touches

| Where                                                      | What                                                                                                                                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `www/index.html`, `www/spectate.html`                      | A viewport meta tag, which neither has, with `viewport-fit=cover`                                                                               |
| `www/style.css`                                            | The layouts, safe areas, `touch-action: none` on the controls, and the loading picture                                                          |
| `src/client/level.ts`                                      | Centre on the part of the window that can be seen, not on all of it. Needed for the deck and the keyboard                                       |
| `src/client/keys.ts`                                       | A second source for the four directions. `releaseArrows` has to let go of the stick too, or the player walks straight back out through a portal |
| `src/client/inventory.ts`                                  | Export cycle and drop, which only keys can reach today                                                                                          |
| `src/client/playerStatsOverlay.ts`                         | Slots and hearts, now one canvas that listens to the mouse only                                                                                 |
| `src/client/chat.ts`, `src/client/chatLog.ts`              | The text field above the keyboard (`visualViewport`), the age of each message, and the fade                                                     |
| `src/client/mute.ts`, `src/client/audio.ts`                | Mute from a button, and a volume each for sound and music. The message that says "M turns it on" is wrong on a phone                            |
| `src/client/connectionStatus.ts`, `src/client/outdated.ts` | The Reload button                                                                                                                               |
| `src/client/spectate.ts`                                   | The gear and the speech bubble                                                                                                                  |
| A new module for the settings                              | Used by the game and the spectate page. `src/client/settings.ts` is taken: it holds constants                                                   |

The protocol does not change.

## Not checked

- Anything on a real phone: whether thumbs reach, the real keyboard, the notch,
  and sharpness at density 3.
- How it reads over the new art. The scenes are today's tiles at the new size.
- The working board in Claude Design itself. Its own code passed when run
  outside of it in Chrome, with a mouse and with two fingers at once.
