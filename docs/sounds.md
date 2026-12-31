# Sounds

Every sound has a name. Most are made by a synthesizer in the client, from numbers in
`src/client/synth/patches.json`. Voices are still recordings, in `www/sounds/`. This
is the list of both, and of what else could make a sound.
[sound-system.md](sound-system.md) is the design behind it.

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

## Recordings

Each is a file named after its sound, such as `bleat.mp3`.

- **Format**: mp3, mono, 44.1 kHz. `.ogg`, `.m4a` and `.wav` work too. If a sound
  comes in several formats, the first that the browser can play is used, in the
  order mp3, ogg, m4a, wav.
- **Variants** are numbered from 0, as in `hit_grunt0.mp3`. Each play picks one at
  random.
- A file that cannot be played is skipped, with one warning in the console.
- A file for anything but the recorded sounds below is never played, and fails
  `npm test`.

## Who plays what

- **World** sounds are announced by the server, in a `sound` message
  ([protocol.md](protocol.md)), and heard by everybody in the region. They fade
  with distance, to nothing at 25 tiles. They come from both ears alike.
- **Private** sounds are played by the client on its own, at full volume, and
  nobody else hears them.
- **Spectators** hear the world as the player they watch does, and as loud, but
  none of the private sounds.

**M** turns all sound off and on, and the browser remembers it.

## Synthesized

| Name                | Plays when                                          | Who hears it | Made of                                  |
| ------------------- | --------------------------------------------------- | ------------ | ---------------------------------------- |
| `weapon_swing`      | a player or a soldier swings a weapon, hit or miss  | world        | a whoosh of air                          |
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

`door` and `portal` are heard at both ends: by those left behind, and by those
where the player comes out. The player, and whoever is spectating it, hears them
once.

## Recorded

| Name            | Plays when                                           | Who hears it | Files |
| --------------- | ---------------------------------------------------- | ------------ | ----- |
| `bleat`         | a sheep, every 8 to 20 seconds                       | world        | 1     |
| `hit_grunt`     | anybody is hurt; also when you die                   | world        | 4     |
| `wolf_howl`     | a wolf, every 15 to 30 seconds, unless it is hunting | world        | 1     |
| `zombie_attack` | a zombie strikes at somebody                         | world        | 1     |
| `zombie_groan`  | a zombie, every 5 to 8 seconds                       | world        | 1     |

`zombie_attack` was last heard in the Python version. The file stayed, but nothing
played it until now.

Your own grunts are the exception to "announced by the server": others hear them
that way, while your client plays them when it is told that your health went down.

## Proposed

Not wired. Roughly in the order I would add them.

| Name                       | When                                          | Why, and why not yet                                                                                         |
| -------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `player_death`             | you die                                       | Dying should not sound like any other blow.                                                                  |
| `creature_death`           | anything else dies                            | Same. The last blow already grunts, so it is not silent.                                                     |
| `heartbeat`                | your health is below 30                       | The hearts already shake then, but you are looking at the fight. Needs a loop and good judgement of volume.  |
| `refused`                  | you eat at full health, or pick up when full  | Both do nothing at all today, which looks like a bug. Needs the server to say that it refused.               |
| `chest_hit`                | a blow to a chest that does not break it      | It gives up an item each time, in silence.                                                                   |
| `weapon_hit`               | a swing lands                                 | Would tell a hit from a miss, but `hit_grunt` mostly does so already.                                        |
| `swing_sword`, `swing_axe` | in place of `weapon_swing`, by kind of weapon | Six kinds of weapon exist. Worth it once they also differ in damage and speed.                               |
| `wolf_bite`                | a wolf strikes                                | Zombies have such a sound and wolves do not.                                                                 |
| `death_waker_summon`       | a death waker shakes and raises zombies       | It shakes for two and a half seconds, which is a warning you can only see.                                   |
| `soldier_alarm`            | a soldier goes after somebody                 | Tells you that you are in trouble before he is on the screen.                                                |
| `step_grass`, `step_stone` | every other stride, by tileset or tile        | Adds the most life, and the most noise: every villager walks. After the graphics are redone, and only yours. |
| `chat_message`             | somebody else says something near you         | Useful in a hidden tab, but villagers chatter all the time, so only for players.                             |
| `effect_end`               | a potion wears off                            | Blindness and flipping end visibly; the end of invincibility you would want to hear.                         |
| dungeon and night music    | in place of the one `daylight` loop           | The client can already fade from one loop to another. Only the tracks are missing.                           |

Sounds for walking from one field to the next, for menus and for weather are left
out on purpose: the first happens all the time, and the game has neither of the
others.
