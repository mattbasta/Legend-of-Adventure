# Sounds

Every sound has a name, and is made by a synthesizer in the client, from numbers in
`src/client/synth/patches.json`. This is the list of them, and of what else could make
a sound. [sound-system.md](sound-system.md) is the design behind it. Only the music is
a recording.

## Changing a sound

Open `/editor/sounds`, in production or on your own server. What you change there is
how the game sounds to you, in that browser. To change it for everybody:

1. Choose **Save to a file**. It has all the sounds, changed or not.
2. Replace `src/client/synth/patches.json` with it, and look at the diff.
3. Run `npm test`, which checks that no sound is broken, silent, too loud or too long.

## Adding a sound

Give it a name in `src/shared/worldSounds.ts` if the server is to announce it, and a
description in `src/client/soundTable.ts`. Then it needs a patch, without which it does
not compile. Copy that of another sound, and change it in the editor. Add it to the
table below, or `npm test` fails.

A new name in `worldSounds.ts` is a change to the [protocol](protocol.md).

## Making a voice

Turn up **Mouth**, which shapes a layer the way a mouth does, and pick a **Vowel**.
They run from "oo" through "oh", "ah" and "eh" to "ee", and **Vowel slide** goes from
one to another while it sounds. A longer **Throat** makes it bigger, whatever its
pitch. A saw wave works best, and noise whispers. Or start over from **Voice** or
**Growl**.

For something wet, leave the filters' **Resonance** alone, which rings like metal. Use
short sine waves that slide up, which are bubbles, and noise with a mouth that goes
from "oo" to "ah". Repeat them, and turn up **Uneven**, or they sound like a machine.

## Trying it out

**Listening**, in the editor, is how a sound comes to a player: in which kind of
region, under which potion, and from how far to the left or right. It changes nothing
about the sound, and is forgotten when you leave.

## Places

What each kind of region sounds like is in `src/client/places.ts`: its echo, what its
walls leave of the music, the noise that is always there, and which sounds happen now
and then, how often and how far away. What potions do is in `src/client/hearing.ts`.
To add something that happens now and then, put its name in `AMBIENT_SOUNDS`
(`src/client/soundTable.ts`), and the sound in a place.

## Who plays what

- **World** sounds are announced by the server, in a `sound` message
  ([protocol.md](protocol.md)), and heard by everybody in the region. They fade
  with distance, to nothing at 25 tiles, and lose what is high before that. They come
  from the side that they are on.
- **Ambient** sounds are in the world as well, but each client makes up its own. No
  two players hear the same drip.
- **Steps** are like that too. Each client works out from who is moving when a foot comes
  down, and the server knows nothing of it. They are heard from up to 10 tiles away.
- **Private** sounds are played by the client on its own, at full volume, and
  nobody else hears them. Neither echoes nor potions do anything to them.
- **Spectators** hear the world as the player they watch does, potions included, and
  as loud. They have ambient sounds and steps of their own, and none of the private ones. They
  are not told about the player's health, so they hear nothing of that.

**M** turns all sound off and on, and the browser remembers it.

## Creatures

| Name                 | Plays when                                                      | Who hears it | Made of                                         |
| -------------------- | --------------------------------------------------------------- | ------------ | ----------------------------------------------- |
| `hit_grunt`          | a person is hurt; also when you die                             | world        | "ooow!" and the like, in their own voice        |
| `sheep_hurt`         | a sheep is hurt                                                 | world        | a short, high "meh!"                            |
| `wolf_hurt`          | a wolf is hurt                                                  | world        | a gruff yelp, up and then down                  |
| `zombie_hurt`        | a zombie is hurt                                                | world        | a gravelly grunt                                |
| `death_waker_hurt`   | a death waker is hurt                                           | world        | a wet slap, a squelch and bubbles               |
| `bleat`              | a sheep, every 8 to 20 seconds                                  | world        | a wavering "meh-eh-eh"                          |
| `wolf_howl`          | a wolf, every 15 to 30 seconds, unless it is hunting            | world        | "aah-ooo", which breaks to a lower note         |
| `zombie_attack`      | a zombie strikes at somebody                                    | world        | a rough snarl                                   |
| `death_waker_gurgle` | a death waker, every 6 to 12 seconds, unless it is summoning    | world        | a thick, bubbling breath                        |
| `death_waker_summon` | a death waker shakes, for the 2.5 seconds before zombies appear | world        | flesh coming to a boil, and bursting at the end |

Whoever is hurt is hurt by a `force`, which makes it louder and longer.

## Talking

What people say in chat is spoken, in the voice of whoever says it, and heard from as
far as it is shown, which is 10 tiles. Zombies moan that way, every 5 to 8 seconds,
so there is no sound for it above. Two can be heard at once, and the nearest come
first. See [Voices](sound-system.md#voices).

## Everything else

| Name                | Plays when                                          | Who hears it | Made of                                  |
| ------------------- | --------------------------------------------------- | ------------ | ---------------------------------------- |
| `weapon_swing`      | a player or a soldier swings a weapon, hit or miss  | world        | a whoosh of air, longer if it is heavy   |
| `eat`               | a player eats, if there was anything to heal        | world        | three crunchy bites                      |
| `potion`            | a player drinks a potion                            | world        | four gulps                               |
| `item_pickup`       | a player picks something up                         | world        | two quick, bright notes                  |
| `item_drop`         | a player drops something with Q or U                | world        | a soft toss and a thud                   |
| `door`              | a player goes into or out of a house or a shop      | world        | a latch, a creak and a thud              |
| `portal`            | a player goes into, deeper into or out of a dungeon | world        | a deep swell that rises, and rushing air |
| `chest_smash`       | a chest or a wooden pot breaks                      | world        | a dull crash, and pieces falling         |
| `pot_smash`         | a clay pot breaks                                   | world        | a bright crash, and shards               |
| `inventory_forward` | you turn the inventory forward (K)                  | private      | a tick, going up                         |
| `inventory_back`    | you turn the inventory backward (J)                 | private      | the same, lower and going down           |
| `heartbeat`         | your health is below 30, faster the lower it is     | private      | two low thumps                           |

`door` and `portal` are heard at both ends: by those left behind, and by those
where the player comes out. The player, and whoever is spectating it, hears them
once.

The heartbeat starts out loud, and gets quieter until you are hurt again.

## Now and then

| Name     | Where                        | Who hears it | Made of                                 |
| -------- | ---------------------------- | ------------ | --------------------------------------- |
| `bird`   | fields                       | ambient      | a few rising chirps and two falling     |
| `drip`   | dungeons                     | ambient      | a drop into a puddle, going up          |
| `stones` | dungeons, a way off          | ambient      | pebbles coming down, with a few thuds   |
| `moan`   | dungeons, seldom and far off | ambient      | wind, or not: a hollow "oh" with breath |

## Walking

| Name         | Where            | Who hears it | Made of                           |
| ------------ | ---------------- | ------------ | --------------------------------- |
| `step_grass` | fields           | steps        | a soft swish, and a faint thud    |
| `step_stone` | dungeons         | steps        | a dry tap, and the toe after it   |
| `step_wood`  | houses and shops | steps        | a hollow knock on the floorboards |

There is one for each kind of region, in `places.ts`, and not for each tile. So the
paving of a town sounds like the grass around it.

How somebody walks is in `FOOTSTEPS` (`src/client/footsteps.ts`), by type of entity:

- **`heft`**, from 0 to 1, where 0.5 is a grown-up. The step gets it as its `weight`.
- **`cadence`**, in steps a second. It does not depend on how fast they go.
- **`footwear`**, which is shoes, boots, bare feet, paws or hooves, and changes the sound
  of the ground a little. What each does is in `FOOTWEAR`.

Whoever is not in the list makes no sound. In the editor, **Weight** and **Feet** try out
any of them.

## Proposed

Not wired. Roughly in the order I would add them.

| Name                       | When                                          | Why, and why not yet                                                                                  |
| -------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `player_death`             | you die                                       | Dying should not sound like any other blow.                                                           |
| `creature_death`           | anything else dies                            | Same. The last blow already grunts, so it is not silent.                                              |
| `refused`                  | you eat at full health, or pick up when full  | Both do nothing at all today, which looks like a bug. Needs the server to say that it refused.        |
| `chest_hit`                | a blow to a chest that does not break it      | It gives up an item each time, in silence.                                                            |
| `weapon_hit`               | a swing lands                                 | Would tell a hit from a miss, but whoever is hit mostly does so already.                              |
| `swing_sword`, `swing_axe` | in place of `weapon_swing`, by kind of weapon | The weight of each can be heard already. Worth it once they also differ in damage and speed.          |
| `wolf_bite`                | a wolf strikes                                | Zombies have such a sound and wolves do not.                                                          |
| `soldier_alarm`            | a soldier goes after somebody                 | Tells you that you are in trouble before he is on the screen.                                         |
| dungeon and night music    | in place of the one `daylight` loop           | A dungeon only filters it. The client can fade from one loop to another: only the tracks are missing. |

Sounds for walking from one field to the next, for menus and for weather are left
out on purpose: the first happens all the time, and the game has neither of the
others.
