# Manual smoke checklist

Run before landing each phase. Start the server with `npm run dev` (set `PORT` if
8080 is taken), then open http://localhost:8080/.

## Baseline (Phase 0)

- [ ] Page loads, level renders (town plaza at spawn), no console errors
- [ ] WASD/arrow movement works; camera follows
- [ ] Region slide: walk off the edge of the field → adjacent field loads
- [ ] Portal: enter a town house/shop → interior loads; exit returns to town
- [ ] Chest: attack (Space/L) a shop chest → items drop; walk over item → picked up
- [ ] Pot: smash a pot → item or ambush spawns, smash sound plays
- [ ] Inventory: cycle (J/K), use food (heals), drop (Q/U)
- [ ] Chat (T): multi-word message reaches a second client intact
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

Open one browser tab on its own: a second player is a known cause of console
errors. `T` opens chat, where the commands go.

- [ ] `/tel 40 40`, `/spn sheep`: it wanders, bounces only while moving, and
      bleats within 20 seconds
- [ ] Walk away and back in through a slide or `/tel`: a sheep that was already
      walking is drawn walking, not standing still
- [ ] Hit the sheep: blood, a grunt, and it runs
- [ ] Hit it again: it vanishes in a dark burst, and about half the time leaves
      meat, which goes into the inventory when you walk onto it
- [ ] `/spn chest`, `/spn pot`: both are empty, and break with a smash at the
      first blow
- [ ] `/tel 31 42 overworld,field:0:0,shop:1:1`: the pot you stand on breaks
      and what was in it goes into the inventory
- [ ] `/tel 37 26 overworld,field:0:0,house:3:1`: the chest above you gives up
      one item per blow, then breaks
- [ ] Turn to face a direction and drop an item (Q): it lands a tile away, and
      comes back when you walk onto it

## Wolves and zombies

`/god on` first: a hunter that reaches you bites ten times a second, and kills
in about one. You swing at the spot you stand on, so step into a hunter that is
above you or to your right before hitting it. For open ground with nothing else
about, use `/tel 24 20 overworld,field:3:7`.

- [ ] `/spn wolf`, then walk away and stop: it comes straight to where you are,
      not to where you last turned, and bites
- [ ] Hit it once: it dies in a burst and always leaves meat
- [ ] `/spn wolf`, then `/tel` 30 tiles off: within half a minute it howls, and
      stands still for 4 seconds
- [ ] `/spn wolf` twice: they fight until one is left
- [ ] `/spn zombie`: no nametag, faster than a wolf, and groans aloud and in
      chat every 5 to 8 seconds
- [ ] Hit it: a squish rather than blood. It takes eight hits and drops nothing
- [ ] `/spn zombie` twice, then `/tel` 30 tiles off: they leave each other
      alone. Come back and let both at you, and they end up fighting
- [ ] `/tel 14 14 overworld,field:0:0,dungeon:1:1`: a zombie and a death waker,
      which is still a placeholder. The zombie may prefer it to you
- [ ] Hold a direction through a house door and out again: you keep walking on
      the other side, and are not thrown back through

## Slash commands and deaths

- [ ] `/help` lists the commands; a bad argument gets a usage line
- [ ] `/tel X Y` in the same region redraws the level and everyone in it, and
      the game does not freeze
- [ ] `/hea 0` in the spawn region: burst, "You have died.", full health again,
      and you can still move
- [ ] `/god on`, `/hea 0`, `/god off`: you survive, with one heart
- [ ] `/giv p3` adds a potion; `/giv nonsense` is refused
- [ ] `/efx flip` turns you upside down until `/efc`
