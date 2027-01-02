# Manual smoke checklist

Run the sections a change touches. Start the server with `npm run dev` (set
`PORT` if 8080 is taken), then open http://localhost:8080/.

## Baseline (Phase 0)

- [ ] Page loads, level renders (town plaza at spawn), no console errors
- [ ] WASD/arrow movement works; camera follows
- [ ] Stand against a wall, facing along it, and tap towards it: the player turns
      to face it. Try all four sides; a second player sees each turn
- [ ] Region slide: walk off the edge of the field → adjacent field loads
- [ ] Portal: enter a town house/shop → interior loads; exit returns to town
- [ ] Chest: attack (Space/L) a shop chest → items drop; walk over item → picked up
- [ ] Pot: smash a pot → item or ambush spawns, smash sound plays
- [ ] Inventory: cycle (J/K), use food (heals), drop (Q/U)
- [ ] `/hea 20`, then press 2: the food in the second slot is eaten and the sword
      stays in the first. Holding 2 eats only once, pressing the number of an
      empty slot does nothing, and typing numbers into chat uses nothing
- [ ] `/spn sheep`, stand on it, and hammer Space: it bleeds at most once every
      0.75 seconds
- [ ] Chat (T): multi-word message reaches a second client intact
- [ ] Chat is white, on a shade that follows each line of text and is not one big
      box; the box to type in ends where the chat does
- [ ] Say ten things quickly: the higher up, the fainter. Each fades away from one
      to six seconds after it came. T: all ten are back in full. Escape: the old ones
      are gone at once
- [ ] Reload with the cache off and the network throttled: names and item counts
      appear a little later than the rest, and never in another font. No request
      goes to another host, on `/`, `/spectate/EID` or `/editor/sounds`
- [ ] Say something that ends in T or Q, pressing Enter before letting go of the
      letter: the chat stays closed and nothing is dropped. T then opens it, empty
- [ ] Slash command (e.g. `/bogus`): server stays alive, replies "Unknown command"

## NPCs (Phases 4-6, grows per phase)

- [ ] Sheep wander fields, bounce animation, stay out of water/walls (Phase 4)
- [ ] Sheep flee when attacked; killing one drops meat ~50% (Phase 5)
- [ ] Wolf chases the player and deals damage at melee range (Phase 5)
- [ ] Death → items drop, respawn at (0,0) 50,50, client survives (Phase 5)
- [ ] Dungeon: zombies chase; death waker shakes and spawns zombies (Phase 6)
- [ ] Town: soldiers guard, villagers wander and chatter (Phase 6)
- [ ] Attack a child in town → soldiers converge and retaliate (Phase 6)
- [ ] Soldier death drops a leveled sword (Phase 6)

## New entity tree

`T` opens chat, where the commands go.

- [ ] `/tel 40 40`, `/spn sheep`: it wanders, bounces only while moving, and
      bleats within 20 seconds
- [ ] Walk away and back in through a slide or `/tel`: a sheep that was already
      walking is drawn walking, not standing still
- [ ] Hit the sheep: blood, a grunt, and it runs
- [ ] Hit it again: it vanishes in a dark burst, and about half the time leaves
      meat, which goes into the inventory when you walk onto it
- [ ] `/spn chest`, `/spn pot`: both are empty, and break with a smash at the
      first blow
- [ ] `/tel 31 45 overworld,field:0:0,shop:0:0:0`: the pot you stand on breaks
      and what was in it goes into the inventory
- [ ] `/tel 9 44 overworld,field:0:0,house:0:0:5`: the chest above you gives up
      one item per blow, and breaks with the sixth
- [ ] Go into a few shops and houses in the town: no two have the same rooms and
      contents
- [ ] Turn to face a direction and drop an item (Q): it lands a tile away, and
      comes back when you walk onto it, but not in the first two seconds
- [ ] The dropped item is seen to fly there from you, and meat from the animal
      that left it. Leave the region and come back, or reload: it just lies there
- [ ] What was in a chest or a pot is seen to fly out of it
- [ ] Drop one facing a wall: it lands at your feet, not in the wall, and comes
      back after two seconds if you stay. Another player can take it at once

## Wolves and zombies

`/god on` first, or fight back: a hunter that reaches you takes a heart every
second and a half. For open ground with nothing else about, use
`/tel 24 20 overworld,field:3:7`.

- [ ] `/spn wolf`, then walk away and stop: it comes straight to where you are,
      not to where you last turned, and bites every second and a half
- [ ] Hit it, from whichever side it is on: it fights on after two blows and runs
      after the third. The fourth kills it, and it always leaves meat
- [ ] `/spn wolf`, then `/tel` 30 tiles off: within half a minute it howls, and
      stands still for 4 seconds
- [ ] `/spn wolf` twice, then `/tel` 30 tiles off: they leave each other alone.
      Come back and let both at you: now and then one bites the other, and they
      fight. `/tel` away again: within ten seconds they have made up, both alive
- [ ] `/spn zombie`: no nametag, faster than a wolf, and groans aloud and in
      chat every 5 to 8 seconds
- [ ] Hit it: a squish rather than blood. It takes eight hits and drops nothing
- [ ] `/spn zombie` twice, from different spots: the same truce as wolves, and the
      same accidents. They never run, and are quicker to forget
- [ ] `/spn zombie`, then pace back and forth next to it: it still hits you every
      second and a half
- [ ] `/tel 14 14 overworld,field:0:0,dungeon:1:1`: the zombies come for you
      and pay no attention to the death waker
- [ ] Hold a direction through a house door and out again: each time you stop on
      the other side until you press a key anew, and are not thrown back through
- [ ] `/tel 37 77 overworld,field:1:0`: the same goes for the dungeon there
- [ ] Hold a direction off the edge of a field: you keep walking in the next one

## Two players

Open the game in two tabs, side by side: browsers slow hidden tabs down. Keep
both consoles open; neither should show an error.

- [ ] Each sees the other, labelled "Player", walking when they walk and facing
      the way they last went
- [ ] Reload in a town: nobody looks like a player, not even soldiers and others
      who have yet to move
- [ ] Walk left and stop, then reload the other tab: still facing left
- [ ] `/nam Alice`: the new name shows in the other tab, also after a reload
- [ ] Stand next to each other and swing: the other one bleeds and loses a heart
- [ ] `/tel 40 40`: gone from one spot and standing at the other
- [ ] Go through a door, or close the tab: gone from the other's screen

## Settings

- [ ] The gear opens and closes them, and so does Escape. WASD still walks, and Space
      on a button of the panel presses it rather than using what is in your hand
- [ ] Sound down to 0: only music. Music down to 0 and Sound up: only the rest,
      ambience and voices included. Each step of Sound ticks. A reload forgets nothing
- [ ] Mute, by the button and by M: both show it, and the gear becomes a speaker
- [ ] Load a file from the sound editor: it says how many sounds, they are heard, and
      an open editor has them too. Reset: the game's own again. Load a picture: it says
      why not, and nothing changes
- [ ] No "Walk with" on a computer
- [ ] `/spectate/EID`: the same settings. The speech bubble turns gold and shows the
      whole log, with no field to type in, until it is pressed again

## Touch

On a phone, upright and then sideways. To get there from another machine, use the
computer's address in place of `localhost`. Chrome's device toolbar will do for most
of it, but has no keyboard and one finger.

- [ ] Nothing is under the notch or the bar at the bottom. The scene is not zoomed by
      pinching a button or tapping twice
- [ ] Put a thumb down left of the middle of the scene: the stick comes to it. Push in
      all eight directions, and let go: the player stops, still facing that way
- [ ] Walk with one thumb and press the hand with the other: both work
- [ ] The hand is gold while held, and used when let go. Slide off it first: nothing
      happens. The same for the slots, the arrows and Drop
- [ ] Hold the stick through a door: you stop on the other side, and the knob is no
      longer gold, until the thumb has been back in the middle
- [ ] Settings, Pad: a pad in place of the stick. A reload keeps it
- [ ] The speech bubble brings up the keyboard, with the field right above it and the
      log above that. Send something, and close it: all is where it was
- [ ] Turn the phone while walking, and while the settings are open
- [ ] The first touch starts the music
- [ ] `/hea 20`: the hearts jump, and the edge of the scene is red
- [ ] Stop the server: the spinner, and dark controls. Start it: all is back
- [ ] The same on a tablet, and in a small window on it

## Spectating

Type `/get #eid` into chat in one tab, and open `/spectate/EID` in a second one,
side by side.

- [ ] The level, everyone in it (people and animals too) and the player show at once, with the player in
      the middle or, near an edge, where it is in its own tab. No inventory, no
      hearts, and no errors in either console
- [ ] Walk about, along walls too, stop and turn: the spectator's camera stays on
      the player, which walks and faces the same way
- [ ] Press the arrows, Space, Q, 2 and T in the spectator's tab: nothing happens
      in either
- [ ] Go through a door and out, and off the edge of the field: the spectator comes
      along every time
- [ ] Chat: the spectator shows what the player says, and what people near it say,
      but not slash commands or their replies
- [ ] `/spn wolf` and fight it: blood on both, and the wolf's death. Let it bite
      you ten times: "The player has died.", and the spectator goes on watching in
      the spawn town
- [ ] `/efx flip`, then reload the spectator: still upside down. `/efc` ends it
- [ ] Open the spectator in two more tabs and close one: the player notices
      nothing, and the others go on
- [ ] Close the player's tab: "The player has left the game." and no spinner. The
      network panel shows no further tries
- [ ] Walk off all four edges of the field: the spectator never sees the far side of
      the old field before the new one
- [ ] Let go of the arrow just as you walk out of a house, and `/tel 30 90` with an
      arrow held: the spectator ends up where you are
- [ ] Put another tab over the spectator's, walk ten tiles or more in a straight
      line and say something: it is there when you come back, or once the speech
      bubble is pressed if that took more than six seconds
- [ ] `kill -9` the server while watching, start it again and join: the spectator
      says "There is no such player.", and does not show the new one
- [ ] `/spectate/nobody`: "There is no such player." and no further tries
- [ ] Restart the server while watching: "The server is restarting." and no further
      tries, since the player will be a new one

## Town species and the death waker

Same open ground, and `/god on` for anything to do with guards or zombies.
`/spn` puts things a step and a half in front of you, so step up to hit them.

- [ ] `/spn homely`, `/spn trader`, `/spn child`: each keeps one name and one
      sprite, also after you leave and come back; they drift about, and say
      something every few seconds
- [ ] Hit one: blood, a grunt, and it runs. The homely is slow about it
- [ ] Swing a few tiles from a child, hitting nothing: it runs all the same
- [ ] `/spn soldier`: stands where it is and says nothing, however long you wait
- [ ] Hit anybody within 50 tiles of a soldier, or just swing at nothing: it
      runs you down, hits you every second and a half, and shouts a threat every
      3 to 8 seconds
- [ ] Hit the soldier 10 times: it runs. Three more and it dies, leaving one sword
- [ ] `/spn soldier`, then a wolf, a zombie or a death waker within 15 tiles of
      it: it attacks at once, with no crime needed
- [ ] `/spn child`, `/spn bully`: he chases, and in the open the child gets away.
      When he does catch it nobody is hurt, you included, and a soldier next to
      them does nothing
- [ ] Hit the bully: he runs from you, even past a child
- [ ] `/spn death_waker`: within ten seconds it stops, shakes for two and a half,
      and raises one to three zombies. It never has more than six about
- [ ] In the spawn town, `/tel 40 40`: villagers chatter, and wolves that wander
      in are dealt with by the soldiers

## Slash commands and deaths

- [ ] `/help` lists the commands; a bad argument gets a usage line
- [ ] `/tel X Y` in the same region redraws the level and everyone in it, and
      the game does not freeze
- [ ] `/hea 0` in the spawn region: burst, "You have died.", full health again,
      and you can still move
- [ ] `/tel 24 20 overworld,field:3:7`, `/spn wolf`, and let it bite you ten
      times: you wake up in the spawn town with full health and empty pockets.
      Go back, and what you carried lies where you fell
- [ ] The same with `/god on`: health runs out, and you carry on
- [ ] `/god on`, `/hea 0`, `/god off`: you survive, with one heart
- [ ] `/giv p3` adds a potion; `/giv nonsense` is refused
- [ ] `/efx flip` turns you upside down until `/efc`

## Reconnecting

Before each of these, use `/tel 24 20 overworld,field:3:7`, `/giv p3`,
`/hea 20` and `/efx flip`, so that there is something to forget.

- [ ] Restart the server (save any file it loads): the level gives way to the
      spinner and "The server is restarting. Reconnecting…", and within a few
      seconds you are back in the spawn region: right way up, with full health,
      a new player's inventory, and nobody drawn twice
- [ ] Hold a direction throughout: you are walking again as soon as you are back
- [ ] Stop the server for half a minute: the browser's network panel shows tries
      further and further apart, never more than 15 seconds, and no messages.
      Start it again and you come back without a reload
- [ ] Raise `PROTOCOL_VERSION` in `src/shared/protocolVersion.ts` with the page
      open: once the server is back, the page reloads itself, once. If that does not
      help, it says that there is a new version, with a button to reload
- [ ] Load the page while the server runs with `MAX_CONNECTED_PLAYERS=1` and
      another tab has the place: "The server is full. Trying again…". Close the
      other tab and you get in

## Frame loop

- [ ] Walking 15 tiles takes 2 seconds, and just as long with the display or the
      browser at another refresh rate (`settings.show_fps` shows the rate)
- [ ] Hold a direction and switch to another tab: in a second window you see the
      first player stop at once. Come back a minute later: it has not moved, and
      the animals and people around are where the second window shows them
- [ ] Hold a direction, click on another window next to the game, and let go: the
      player stops as soon as the other window has the keyboard. The same when you
      press T and let go in the chat, and on a Mac when you let go while Cmd is down
- [ ] Hold Space and press T, or click on another window: nothing is used, and the
      brackets around the first slot are not left lit
- [ ] Hold a direction into the next region: one new level, and no errors
- [ ] Keep walking, also into the next region, while resizing the window, and
      right after a restart of the server: the scene never flickers to the page's
      dark background. The restart itself shows the spinner
- [ ] In a window larger than the level (zoom out inside a house), walk along
      the walls: nothing is left behind outside the level

## Sound

- [ ] Load the page and press nothing: silence, and no errors or warnings about
      audio in the console
- [ ] Press a movement key, or reload and click: quiet music fades in within a
      second or so. Leave it for two and a half minutes: it starts over
- [ ] `/spn zombie` and let it hit you: a grunt over the music. `/spn sheep` and stay near: it bleats,
      and fainter the further off you are, down to nothing at 25 tiles
- [ ] Press a movement key right after a restart of the server: the music has
      kept playing, and there is still only one of it

### Every sound, by ear

[docs/sounds.md](../docs/sounds.md) says what each should be like. Have a second
player stand a few tiles away and listen there too, muting one tab at a time in the
browser. No sound is quite the same twice.

- [ ] K, then J: a tick going up, then one going down. The other player hears
      neither. `/tel 40 40`, drop all but one kind of item, and both keys are silent
- [ ] Hold Space, or hammer it, with a sword in the first slot: a whoosh, at most
      every 0.75 seconds, for both players. Walk apart: they fade for the other one,
      to nothing at 25 tiles
- [ ] `/hea 20`, then eat: three bites, for both. Eat again at full health: silence
- [ ] `/giv p1` and drink it: four gulps, for both
- [ ] Q: a soft thud. Walk onto the item after two seconds: two bright notes
- [ ] Break a pot and a chest: a bright crash and a dull one
- [ ] Go into a house: a door, once. The other player hears it from the street, and
      again when you come out
- [ ] `/tel 37 76 overworld,field:1:0` and walk up into the dungeon, and out again:
      a deep swell each time
- [ ] `/spn zombie` with `/god on`: a snarl with each of its blows, and a moan every 5
      to 8 seconds, which is what it says in the chat
- [ ] `/spn wolf` with `/god on`, and stay out of its reach: a howl within 30 seconds
- [ ] `/spn death_waker` with `/god on`: it gurgles within 12 seconds. Once it shakes it
      comes to a boil, and bursts as the zombies appear
- [ ] Hit a sheep, a wolf, a zombie, a death waker and a villager: a bleat, a yelp, a
      gravelly grunt, a squelch and an "ooow!". Nobody could mix them up
- [ ] `/giv wbo.plain.1` and `/giv wha.plain.1`, and swing both: a flick and a heavy
      whoosh
- [ ] `/spn soldier` and hit something near it: a whoosh with each of its blows
- [ ] Open `/spectate/EID` of the player, click in it once (browsers want that),
      and go through the list again: it sounds the same as the player's own tab,
      a door or portal once each way, but K and J are silent
- [ ] M: silence, music included, and the chat says so. Reload: still silent. M again:
      the music is back. M typed into chat is only a letter

### Talking

- [ ] Say something: you hear it, in your own voice. The other player hears the same one,
      and sounds different from you
- [ ] `So?` rises at the end, `HEY` and `hey!` are louder than `hey`, and `привет` is
      spoken too. `/loc` and its answer are not
- [ ] Paste a page of text: it is over after two and a half seconds
- [ ] Stand in a crowd of villagers (`/spn child`, `/spn homely`, `/spn trader`,
      `/spn soldier`): children are high, men low, old women slow and hoarse, and
      nobody called Grandma has a young face. Never more than two at once, and the
      nearest are heard
- [ ] Walk away from them: nobody is heard whose words do not show in the chat
- [ ] Hit somebody who is talking: they stop, and grunt in the same voice
- [ ] `/efx flip`: speech is backwards. In a dungeon it echoes
- [ ] Go through a door while somebody talks: they do not follow you inside

### Footsteps

- [ ] Walk in a field, a house and a dungeon: a swish, a knock and a tap that echoes. They
      are quieter than all else, and stop when you do. Walk into a wall: silence
- [ ] Tap a key quickly: no more steps than in walking
- [ ] `/spn soldier`, `/spn child`, `/spn sheep` and `/spn wolf`: heavy boots, light and quick
      shoes, small hooves with each hop, and paws that are hard to hear. None beyond 10
      tiles
- [ ] The other player's steps come from the side they are on. A spectator hears them all

### Places and hearing

With headphones. `/god on` first. What should be there is in
[docs/sound-system.md](../docs/sound-system.md#places).

- [ ] Stand still in a field for a minute: a light wind, and birds from different
      sides
- [ ] `/spn sheep` and walk around it: its bleats come from the side it is on, and
      get duller as well as fainter the further off it is
- [ ] Go into a house and a shop: the music is muffled, and sounds have a short, boxy
      echo. Nothing else makes a noise but who is in there
- [ ] `/tel 37 76 overworld,field:1:0` and walk into the dungeon: the music sinks to a
      rumble, swings echo for two seconds, and water drips. Out again: the echo of
      the portal still rings out, and the birds are back
- [ ] Walk from one field to the next: the wind does not start over
- [ ] `/efx flip` next to a sheep: bleats are backwards, and the music wobbles.
      `/efx blindness`: the music steps back. `/efx drained`: thin and quiet, with a little reverb.
      `/efx invincible`: bright and doubled. `/efc`: all is as before, at a glide
- [ ] K and J are the same through all of that
- [ ] Drink potions (`/giv p1`): each lasts 6 to 12 seconds
- [ ] `/hea 25`: a heartbeat, which gets quieter, and a muffled world. `/hea 5`:
      faster, loud again, and more muffled. Eat: both are gone
- [ ] `/god off`, `/hea 0`: a grunt, silence for a second, and then the world again
- [ ] A spectator hears all of this but the heart, and K and J
- [ ] Stop the server: the wind stops, and the music plays on as in a field

### Sound editor

Open `/editor/sounds` in one tab and the game in another.

- [ ] Click through the list: each sound plays, and its shape is drawn
- [ ] Drag a slider: the sound plays once when you let go. The arrow keys work too,
      and the slider keeps the focus
- [ ] Play five: five times, each a little different
- [ ] Start over from Voice, and drag Vowel from one end to the other: "oo", "oh", "ah",
      "eh", "ee". At no Mouth, the sliders after it are off
- [ ] Change `inventory_forward`, and press K in the game: it is the new one, without
      a reload. Reload both: it still is, and the editor marks it as changed
- [ ] Listening: in a dungeon the sound echoes, under `flip` it is backwards, and the
      slider moves it from ear to ear. Undo does not touch any of that, and a reload
      forgets it
- [ ] Voices: every one of them says the line, and so does Enter after another one is
      typed. Moving a slider changes the voice, and a reload brings it back
- [ ] `hit_grunt`, from nobody: the synthesized one. From a child: a child's. With more
      Force it is louder and longer. Other words, with commas between them, take turns
- [ ] `step_wood`: Weight and Feet change it, and are not saved
- [ ] Nudge, undo, redo. Change a second sound and undo twice: the editor goes back to
      the first
- [ ] Save to a file, reset all sounds, and load the file: your changes are back
- [ ] Load a picture, or a file with a word where a number should be: it says why not,
      and nothing changes
- [ ] In a window as narrow as a phone, nothing sticks out to the side
