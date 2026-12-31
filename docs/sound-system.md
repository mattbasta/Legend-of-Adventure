# Sound system design

**Status: a proposal. None of it is built.** What there is today is described in
[sounds.md](sounds.md): recordings where we have them, and beeps where we do not.

## What it is for

1. **One style.** Every sound comes from the same small synthesizer and the same
   set of voice samples, so they belong together, and all of it is free to use.
2. **No two alike.** A sound is rendered anew each time it plays, a little
   different from the last.
3. **Sounds know the circumstances**: who makes them, how hard, in what kind of
   place, and what state the listener is in.
4. **Nothing to fetch.** The 12 recordings and `/sounds.json` are 13 requests and
   about 400 KB. This is none, and about 15 KB more in the client bundle.
5. **Sounds are made in the game's own editor**, with sliders, by whoever feels
   like it.

The music stays: Josh composed it, and it stays a recording.

## The idea in one paragraph

A sound is a **patch**: a few layers of plain numbers. Everything that should
change how it comes out is a **tweak**, and there is only one kind of those. Chance,
the speaker's voice and how hard the blow was are all tweaks, and they add up.
What changes everything at once, such as the echo of a dungeon or being blinded by
a potion, happens afterwards, on the way to the speakers.

```
 patch + tweaks ──> samples ──┬─ distance, left/right ─┐
 ambience ────────────────────┘                        ├─> place ──> hearing ──> volume ──> out
 music ────────────────────────────────────────────────┘  (echo)    (potions)   (settings)
 inventory clicks ───────────────────────────────────────────────────────────────┘
```

The first half is plain TypeScript that turns numbers into samples, so tests can
run it without a browser, as they do the beeps. The second half is Web Audio nodes.
Inventory clicks skip the middle, because they are not in the world.

## Patches

```ts
const PATCHES = {
  door: {
    layers: [
      // The latch, and then the hinge.
      { wave: "noise", from: 3000, decay: 0.04, low: 1500 },
      { wave: "saw", at: 0.08, from: 90, to: 140, hold: 0.2, decay: 0.25 },
    ],
    vary: { pitch: 1, length: 0.1 },
  },
  hit_grunt: {
    layers: [{ say: "ugh" }],
    vary: { pitch: 1.5 },
    args: { force: { level: 6, pitch: 3 } },
  },
} satisfies Record<SoundName, Patch>;
```

- **Layers** are what jsfx lacks. Eating is three crunches, and a door is a click
  and a creak. Each has a start time, a wave (sine, triangle, saw, square or
  noise), a volume shape, a pitch that can slide, step or wobble, and a low-pass
  and high-pass filter. The settings are jsfx's, in seconds and hertz.
- **`say` layers** use the voice samples instead of a wave; see [Voices](#voices).
- **`satisfies`** keeps today's guarantee that a sound without a patch does not
  compile.

The editor writes this file. Names and what they are for stay where they are now,
in `soundTable.ts`.

## Tweaks

```ts
interface Tweak {
  pitch?: number; // semitones
  length?: number; // 0.1 is a tenth longer
  bright?: number; // octaves that the filters move
  level?: number; // decibels
  grit?: number; // 0 to 1, noise mixed in
}
```

These units add up sensibly, so a sound is rendered with the sum of:

| From          | For example                                                 | Decided by                   |
| ------------- | ----------------------------------------------------------- | ---------------------------- |
| **Chance**    | `vary`: up to a semitone either way                         | each client, each time       |
| **Voice**     | a child is 5 semitones up; a grandmother is slow and hoarse | the server, once per entity  |
| **Arguments** | a heavy axe swings lower and longer                         | the server, with the message |

Only `say` layers follow the voice. A child's door does not creak higher.

**Arguments** say what happened, not how it should sound: `{ weight: 0.8 }`, never
`{ pitch: -4 }`. They run from 0 to 1, and the patch says what each does to it, so
the server never has to know about audio, and the editor can show a slider for
each. Which sounds take which arguments is listed in `src/shared/worldSounds.ts`,
and typed: `this.sound("weapon_swing", { weight: 0.8 })`.

To begin with: `weight` for `weapon_swing`, from the kind of weapon, and `force`
for `hit_grunt`, from the damage.

### When to render

A fresh take for each play, without delay. In a prototype, on this Mac:

| Sound                                 | Rendering     |
| ------------------------------------- | ------------- |
| most effects, 0.1 to 0.6 seconds long | 0.1 to 1.1 ms |
| a spoken line of 3.5 seconds          | 1.1 ms        |
| a portal, 1.7 seconds in three layers | 11 ms         |

A phone will be several times slower, and the portal would cost it a frame or
more. So each sound keeps one take ready, and renders the next in idle time once
that has played. Sounds with a voice or arguments cannot be rendered ahead, but
they are the short ones.

## Voices

**Everything alive speaks with the same samples.** The recordings of Ralph go, and
so do the found ones.

The samples are `animalese.wav` from
[animalese.js](https://github.com/Acedio/animalese.js): 26 letters of 0.15 seconds
each. We take the samples but not the code, which is short and builds WAV files for
`<audio>`. Two things have to be added:

- **Held letters.** The voice is steady, at about 250 Hz, so the middle of a vowel
  can be looped. In the prototype a held "A" stays even. That makes `baaaa` with a
  wobble a sheep, `awooo` with a slide a wolf, and `ugh` a grunt, each in its
  owner's voice.
- **Fades** of a few milliseconds between letters, without which the joins click.

| Who          | Pitch   | Also                          |
| ------------ | ------- | ----------------------------- |
| Child        | up 5    | quick                         |
| Bully        | down 4  |                               |
| Men, traders | down 8  |                               |
| Soldier      | down 11 | clipped                       |
| Old women    | down 3  | slow, a little grit           |
| Zombie       | down 16 | very slow, a lot of grit      |
| Death waker  | down 14 | slow, trails off in an echo   |
| Player       | down 6  | up to 3 either way, by player |

These are guesses to start from. Nobody has heard them yet.

### Where a voice comes from

The server gives each entity a `voice`, which is a tweak, and sends it along with
its looks when the entity appears. Nothing is added to the messages that follow:
they already say who they are from.

- **A species' looks become sets of image, names and voice.** Today a villager's
  image and name are drawn separately, so a "Grandma" can turn out to be a young
  man. Drawing a set, and then a name from it, fixes that and gives age and gender a
  place to live. It can take as many random numbers as now, so NPCs go on
  behaving as they did.
- **Each individual differs a little**, by a hash of its eid. Not by its random
  numbers, for the same reason.
- **Your own client is told your voice** when you join, since it never learns your
  eid.

### Speech

Chat is spoken, 75 ms to the letter, by whoever is within 10 tiles, which is how
far chat is shown.

- A question rises at the end. Capitals and exclamation marks are louder.
- Two voices at once at most, the nearest first. A new line from the same speaker
  cuts off the last.
- Nobody talks for more than about 2.5 seconds. Longer lines shorten each word to
  its first and last letter, and fade out after that. Players can send 2,000
  characters, which would otherwise be two and a half minutes.
- Accents are dropped, and letters outside A to Z are mapped onto them, so that no
  language is silent.
- The server's own replies and slash commands are not spoken.

### Size and format

Ogg Opus at 16 to 24 kbit/s is 8 to 12 KB, against 172 KB for the WAV, and is
compiled into the bundle by esbuild's `binary` loader. The bundle is 12 KB
compressed now, and the synthesizer itself adds about 1.

Chrome 156, Firefox 162 and Safari 26's engine all decode it, on this Mac, and the
letters are where they should be. In MP3, Safari has them 13 ms late, so Opus is
right for more than its size. I found no reliable word on which Safari was the first
to do this. A browser that cannot decode it does without voices, with one warning in
the console.

The samples are © Josh Simmons, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). That asks for credit
and a note that we changed them, in `LICENSE.md` and somewhere a player can find.

## Places

Each type of region gets a scene:

| Region      | Echo                       | Music                               | Now and then                    |
| ----------- | -------------------------- | ----------------------------------- | ------------------------------- |
| Field       | none                       | as it is                            | birds, a gust of wind           |
| House, shop | very short, boxy           | muffled, as if from outside         | a creak, a fire                 |
| Dungeon     | long and dark, 1.8 seconds | faint and very low, almost a rumble | drips, a stone, a far-off groan |

- **Echo** is a `ConvolverNode` whose impulse is made of fading noise, in about a
  millisecond, so there is no file for it either.
- **The old echo rings out** while the new one fades in, so the portal sound trails
  off behind you.
- **The same music everywhere**, filtered. That gives each place its own mood out of
  one track.
- **The client has to know the type of region.** It only gets a tileset, which
  houses and shops share, so `level` gets a `kind`.

**Ambience** is played by each client on its own, and no two players hear the same
drip. A scene has a list of sounds with how often and how far away, and may have a
**bed**: a loop of filtered noise for wind or a rumble. A drip is an ordinary patch
at a random spot around you, so it gets its echo and its direction for free.

**Rain** is a bed and many small drops, and muffled indoors. The sound is easy. But
rain has to be the same for everybody and be seen as well as heard, so it needs
weather on the server first, which is a project of its own.

**Distance** should do more than turn the volume down. Far sounds also lose their
highs, and `StereoPannerNode` puts them to the left or right.

## Hearing

What the canvas does for the eyes, this does for the ears. Each effect is a setting
for a fixed row of nodes at the end, which are always there and usually neutral, so
that going from one to another is a glide.

| Effect       | On screen      | To the ears                                            |
| ------------ | -------------- | ------------------------------------------------------ |
| `flip`       | upside down    | everything wobbles in pitch, on a slow sine            |
| `blindness`  | nearly black   | sharper: you hear further, and the music steps back    |
| `drained`    | washed out     | thin, quiet and distant                                |
| `invincible` | nothing        | bright and doubled, which would be the only sign of it |
| Low health   | shaking hearts | muffled, with a heartbeat                              |
| Death        | particles      | everything drops away for a second                     |

Potions last 1 to 2 seconds. That is hardly time to notice any of this, so they
should last longer.

A spectator hears what the player does: effects already reach them, and health is
kept from them on purpose, so they get no heartbeat.

## The editor

`/synth`, served by `npm run dev` and never in production.

- Pick a sound by its name in the game, and change any layer with sliders. It plays
  on every change.
- **Presets** to start from, and **Nudge**, which moves everything slightly. That is
  a better way to find something than randomizing, though that is there as well.
- **Play five** in a row, to hear whether the variation is too much or too little.
- **Try it in place**: choose a scene, an effect, a voice, a distance, and the
  sound's arguments.
- **Undo**, and **Save**, which writes the patch file. The client is rebuilt right
  away, so a reload has it in the game.

Saving means that the dev server writes a file because a page said so. It writes
that one file only, after checking the patches against a schema, and only for
requests from its own page.

## Volume

There is no way to turn anything down today, and speech and ambience make that
urgent. **M** mutes. Music, sounds and voices get a level each, remembered by the
browser.

A limiter at the end keeps ten zombies from clipping, at most 24 sounds play at
once, and the same sound cannot start twice within 40 ms.

## What changes in the protocol

With step 3 below:

- `level` gets `kind`, the type of region.

With step 4:

- An entity gets `voice`.
- `sound` gets `args`.
- **Sounds of your own come from `"local"`** rather than from nobody. They were sent
  from nobody so that your own client would hear them as well, but then nobody can
  tell whose voice it is. Particles already do it this way, and it gets rid of the
  special case for doors that spectators needed.
- Your own grunt is announced like any other, with its `force`. Today your client
  guesses it from your health.

## In what order

Each step is worth having without the next.

1. **Synth and editor.** All sounds that are not voices get patches, beeps are gone,
   and M mutes. You can start making sounds here.
2. **Voices for creatures.** Grunts, bleats, howls and groans from the samples.
   `www/sounds/`, `/sounds.json` and everything that loads them are deleted.
3. **Places and hearing.** Echo, direction, ambience, filtered music, potions, low
   health, and the volume levels.
4. **Who is speaking.** Voices from the server, sets of looks, spoken chat, and
   arguments.

Until step 2 is done, a recording is used where there is no patch, so nothing goes
silent on the way.

### Tests

Rendering takes a source of random numbers, so it can be repeated. For every patch:
no invalid samples, no clipping, silent at the end, and not too long, also with the
largest tweaks. Every type of region has a scene. Long lines are cut. What the nodes
do can only be checked in a browser, and what any of it sounds like only by ear, so
both go into `test/SMOKE.md`.

## Other ideas

Cheap, once the above is there:

- **Picking up several things quickly** climbs a scale, one note each.
- **Footsteps** by what you walk on, for yourself only. The client knows the tiles.
- **Portals hum**, and wells and water can be heard, from where they are. These also
  come from the level.
- **A crowd quiets down** for a moment when a sword is swung.
- **Potion of helium**, or of mumbling: an effect that is a tweak to your own voice,
  which everybody hears.
- **Reversed sounds** while you are upside down.

## Considered, and left out

- **jsfx itself.** All of it is 5 KB compressed, where the prototype is 1. It builds its
  generators with `new Function`, opens an audio context on load, and has one layer
  per sound. The settings are worth copying, and are.
- **Web Audio nodes for the sounds too**, instead of rendering samples. That is less
  work for the CPU, but only runs in a browser, so nothing could be tested, and
  noise and held letters need samples anyway.
- **The same variation for everyone**, by sending a seed. Nobody can compare.
- **Working out voices in the client**, from the image. No protocol change, but two
  lists to keep in step, and no way for a potion or a quest to change a voice.
