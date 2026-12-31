# Sounds

Every sound has a name, and beeps until somebody records it. This is the list of
what to record, how to put it in, and what else could make a sound.

## Putting a sound in

Put a file named after the sound in `www/sounds/` and reload the page: `eat.mp3`
replaces the beeps for `eat`. No code has to change.

- **Format**: mp3, mono, 44.1 kHz. `.ogg`, `.m4a` and `.wav` work too. If a sound
  comes in several formats, the first that the browser can play is used, in the
  order mp3, ogg, m4a, wav.
- **Variants**: number them from 0, as in `weapon_swing0.mp3`, `weapon_swing1.mp3`.
  Each play picks one at random. Any sound can have them, and any number.
- **Start right away.** Silence at the start of the file is heard as lag.
- **Loudness**: a file plays as loud as it is, so match the ones already there.
  The music plays at a tenth of full volume.
- A file that cannot be played is skipped, with one warning in the console. If
  that leaves nothing, the beeps are back.
- A file whose name is not in the table below is never played, and fails
  `npm test`.

`www/sounds/` is part of the image, so a new file goes live with the next deploy.

## Who plays what

- **World** sounds are announced by the server, in a `sound` message
  ([protocol.md](protocol.md)), and heard by everybody in the region. They fade
  with distance, to nothing at 25 tiles. They come from both ears alike.
- **Private** sounds are played by the client on its own, at full volume, and
  nobody else hears them.
- **Spectators** hear the world as the player they watch does, and as loud, but
  none of the private sounds.

The names are in `src/client/soundTable.ts`, along with their beeps. Those the
server can announce are in `src/shared/worldSounds.ts` as well, and leaving one
out of the table does not compile.

## To record

| Name                | Plays when                                          | Who hears it | Length     | Character                                      | Variants |
| ------------------- | --------------------------------------------------- | ------------ | ---------- | ---------------------------------------------- | -------- |
| `eat`               | a player eats, if there was anything to heal        | world        | 0.5-0.8 s  | two or three crunchy bites, no voice           | 2-3      |
| `weapon_swing`      | a player or a soldier swings a weapon, hit or miss  | world        | 0.2-0.4 s  | a whoosh of air; what it hits has its own      | 3-4      |
| `inventory_forward` | you turn the inventory forward (K)                  | private      | under 0.1s | a light tick or leather flick, slightly higher | 1        |
| `inventory_back`    | you turn the inventory backward (J)                 | private      | under 0.1s | the same, slightly lower                       | 1        |
| `door`              | a player goes into or out of a house or a shop      | world        | 0.4-0.8 s  | a wooden door on a latch, opening              | 1-2      |
| `portal`            | a player goes into, deeper into or out of a dungeon | world        | 0.8-1.5 s  | heavy and hollow: stone, or a deep magic swell | 1        |
| `item_pickup`       | a player picks something up                         | world        | 0.1-0.3 s  | small, bright and pleasant; it is heard a lot  | 1-3      |
| `item_drop`         | a player drops something with Q or U                | world        | 0.2-0.4 s  | a soft toss and a thud on the ground           | 1-2      |

`door` and `portal` are heard at both ends: by those left behind, and by those
where the player comes out. The player, and whoever is spectating it, hears them
once.

## Already recorded

| Name            | Plays when                                           | Who hears it | Files |
| --------------- | ---------------------------------------------------- | ------------ | ----- |
| `bleat`         | a sheep, every 8 to 20 seconds                       | world        | 1     |
| `chest_smash`   | a chest or a wooden pot breaks                       | world        | 1     |
| `hit_grunt`     | anybody is hurt; also when you die                   | world        | 4     |
| `pot_smash`     | a clay pot breaks                                    | world        | 1     |
| `potion`        | a player drinks a potion                             | world        | 2     |
| `wolf_howl`     | a wolf, every 15 to 30 seconds, unless it is hunting | world        | 1     |
| `zombie_attack` | a zombie strikes at somebody                         | world        | 1     |
| `zombie_groan`  | a zombie, every 5 to 8 seconds                       | world        | 1     |

`zombie_attack` was last heard in the Python version. The file stayed, but nothing
played it until now.

Your own grunts are the exception to "announced by the server": others hear them
that way, while your client plays them when it is told that your health went down.

## Proposed

Not wired. Roughly in the order I would add them.

| Name                       | When                                          | Why, and why not yet                                                                                             |
| -------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `player_death`             | you die                                       | Dying should not sound like any other blow. For now a real grunt is better than beeps, so add it with its file.  |
| `creature_death`           | anything else dies                            | Same. The last blow already grunts, so it is not silent.                                                         |
| `heartbeat`                | your health is below 30                       | The hearts already shake then, but you are looking at the fight. Needs a loop and good judgement of volume.      |
| `refused`                  | you eat at full health, or pick up when full  | Both do nothing at all today, which looks like a bug. Needs the server to say that it refused.                   |
| `chest_hit`                | a blow to a chest that does not break it      | It gives up an item each time, in silence.                                                                       |
| `weapon_hit`               | a swing lands                                 | Would tell a hit from a miss, but `hit_grunt` mostly does so already.                                            |
| `swing_sword`, `swing_axe` | in place of `weapon_swing`, by kind of weapon | Six kinds of weapon exist. Worth it once they also differ in damage and speed.                                   |
| `wolf_bite`                | a wolf strikes                                | Zombies have such a sound and wolves do not.                                                                     |
| `death_waker_summon`       | a death waker shakes and raises zombies       | It shakes for two and a half seconds, which is a warning you can only see.                                       |
| `soldier_alarm`            | a soldier goes after somebody                 | Tells you that you are in trouble before he is on the screen.                                                    |
| `step_grass`, `step_stone` | every other stride, by tileset or tile        | Adds the most life, and the most noise: every villager walks. Needs several variants, quiet, perhaps only yours. |
| `chat_message`             | somebody else says something near you         | Useful in a hidden tab, but villagers chatter all the time, so only for players.                                 |
| `effect_end`               | a potion wears off                            | Blindness and flipping end visibly; the end of invincibility you would want to hear.                             |
| dungeon and night music    | in place of the one `daylight` loop           | The client can already fade from one loop to another. Only the tracks are missing.                               |

Sounds for walking from one field to the next, for menus and for weather are left
out on purpose: the first happens all the time, and the game has neither of the
others.
