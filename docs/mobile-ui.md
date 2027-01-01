# Mobile UI design

What the game looks like, and how it is played, on a phone. This is a design:
nothing of it is built, and the owner has not decided the
[open questions](#to-decide) yet.

**The design:**
[Legend of Adventure mobile UI](https://claude.ai/artifact/4rcUAtspwtG6BqrBPQptRw)
(private to the owner until they share it). The first board, "Playing (try it)",
works: walk, use, cycle and drop items, chat, and change the settings.

Today nothing in the game answers to touch but the chat's text field, and there
is no way to open that without a keyboard.

In short:

- **Upright**, the controls sit on an opaque deck below the scene, so thumbs
  never cover the game.
- **Sideways and on a tablet**, the same controls lie over the scene in the
  lower corners, at the same size.
- Everything that can be done has a button that can be seen. Nothing needs a
  gesture that the player has to find out about.
- The look comes from the brackets around today's inventory slots: silver at
  rest, gold while pressed, dark when empty or off.

## The controls

| To                       | Do                                                            |
| ------------------------ | ------------------------------------------------------------- |
| Walk, in 8 directions    | Put a thumb on the left and push. The side it goes to is gold |
| Use what is in your hand | The big button. Gold while held, used on release              |
| Use another slot         | Tap it. Sliding off before letting go cancels                 |
| Cycle                    | The arrows at either end of the slots                         |
| Drop                     | The Drop button. One item, from the hand                      |
| Chat                     | The speech bubble, top right                                  |
| Sound, music, mute       | The gear, top right. It turns into a speaker while muted      |

- **Health** is ten hearts, top left. Below 30 they jump, as today, and the edge
  of the scene turns red.
- **Typing** replaces the deck with the phone's keyboard. The text field sits
  right above it, with the log and the player above that.
- **Settings** leave the hearts in view, because the game does not pause.
  Upright, the deck goes on working as well.
- **Connection**: the same messages as today, with the controls dark. A new
  version gets a Reload button.
- **Spectating** has the scene and the log, and no controls.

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

In Pixelify Sans **a 2 is hard to tell from an 8**, which matters for counts and
weapon strength. Pixel Operator does not have that problem.

## To decide

1. **Floating stick or fixed pad?** Recommended: the stick. It comes to wherever
   the thumb lands, so there is no need to look down. The pad never moves, and
   covers less of the scene. The design has both, and a setting to switch; one
   alone is less to build.
2. **What does tapping a slot do?** Recommended, and drawn: it uses the item
   there and then, like the keys 1 to 5. The other way is to take it in the
   hand, which needs a change to the protocol.
3. **Counts in Pixel Operator?** Recommended, because of the 2 and the 8. Drawn
   in Pixelify Sans, as settled before.
4. **Should the log fade after a while on a phone?** Drawn without, as today. It
   covers more of a small screen.
5. **A sound button for spectators?** Drawn without. Muting is on the M key
   only, so a spectator on a phone cannot do it.

"Your own sounds" in the settings is a place for loading a sound file, and can
go without anything else moving.

Left out: a mirrored layout for the left hand, and walking to where one taps,
which would need the client to find a path.

## What building it touches

| Where                                                      | What                                                                                                                                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `www/index.html`, `www/spectate.html`                      | A viewport meta tag, which neither has, with `viewport-fit=cover`                                                                               |
| `www/style.css`                                            | The layouts, safe areas, and `touch-action: none` on the controls                                                                               |
| `src/client/level.ts`                                      | Centre on the part of the window that can be seen, not on all of it. Needed for the deck and the keyboard                                       |
| `src/client/keys.ts`                                       | A second source for the four directions. `releaseArrows` has to let go of the stick too, or the player walks straight back out through a portal |
| `src/client/inventory.ts`                                  | Export cycle and drop, which only keys can reach today                                                                                          |
| `src/client/playerStatsOverlay.ts`                         | Slots and hearts, now one canvas that listens to the mouse only                                                                                 |
| `src/client/chat.ts`, `src/client/chatLog.ts`              | The text field above the keyboard (`visualViewport`), and fewer lines                                                                           |
| `src/client/mute.ts`, `src/client/audio.ts`                | Mute from a button, and a volume each for sound and music. The message that says "M turns it on" is wrong on a phone                            |
| `src/client/connectionStatus.ts`, `src/client/outdated.ts` | The Reload button                                                                                                                               |

The protocol does not change, unless a tap on a slot is to take the item in the
hand.

## Not checked

- Anything on a real phone: whether thumbs reach, the real keyboard, the notch,
  and sharpness at density 3.
- How it reads over the new art. The scenes are today's tiles at the new size.
- The working board in Claude Design itself. Its own code passed when run
  outside of it in Chrome, with a mouse and with two fingers at once.
