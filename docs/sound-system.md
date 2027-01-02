# Sound system design

**Status: built**, in [four steps](#in-what-order): the synthesizer and the editor at
`/editor/sounds`, the creatures, places and hearing, and speech. What every sound is
for is in [sounds.md](sounds.md).

## What it is for

1. **One style.** Every sound comes from the same small synthesizer, and all speech
   from one set of voice samples, so they belong together, and all of it is free to
   use.
2. **No two alike.** A sound is rendered anew each time it plays, a little
   different from the last.
3. **Sounds know the circumstances**: who makes them, how hard, in what kind of
   place, and what state the listener is in.
4. **Nothing to fetch.** The 12 recordings and `/sounds.json` were 13 requests and
   about 400 KB. This is none, and about 25 KB more in the client bundle, half of
   which is the recorded voice.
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
run it without a browser. The second half is Web Audio nodes.
Inventory clicks skip the middle, because they are not in the world.

## Patches

They are in `src/client/synth/patches.json`:

```json
{
  "door": {
    "layers": [
      { "wave": "noise", "level": 0.6, "decay": 0.05, "low": 1500 },
      { "wave": "saw", "at": 0.08, "hold": 0.16, "pitch": 85, "slide": 7 }
    ],
    "vary": { "pitch": 1.5, "length": 0.12 }
  }
}
```

- **Layers** are what jsfx lacks. Eating is three crunches, and a door is a click
  and a creak. Each has a start time, a wave (sine, triangle, saw, square or
  noise), a volume shape, repeats, even or not, a pitch that can slide, jump or wobble, and a
  low-pass and high-pass filter. Those settings are jsfx's, in seconds and hertz.
  `SETTINGS` in `patch.ts` lists them with their limits and defaults, and a layer
  mentions only those that differ.
- **`vary`** is how far chance may take the sound each time it plays.
- **A mouth** is what jsfx lacks too; see [Creatures](#creatures).
- **`say`** is a row of words, such as `"ooow!, oooof!"`. If whoever makes the sound has
  a voice, one of them is said in place of the layers; see [Voices](#voices).
- **`args`** is what each [argument](#tweaks) does to it.
- **It is plain JSON**, so that the file the editor saves is the file in the source.
  A sound without a patch still does not compile.

Names and what they are for are in `soundTable.ts`.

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

Only words follow the voice. A child's door does not creak higher, and a zombie's snarl
is made for a zombie as it is.

**Arguments** say what happened, not how it should sound: `{ weight: 0.8 }`, never
`{ pitch: -4 }`. They run from 0 to 1, where 0.5 is nothing special. The patch says
what each does to it at 1, and at 0 it does the opposite, so the server never has to
know about audio, and the editor can show sliders for each. Which sounds take which
arguments is listed in `src/shared/worldSounds.ts`, and typed:
`this.sound("weapon_swing", { weight: 0.8 })`.

- **`weight`** of what is swung, by the kind of weapon: from a bow, which is a flick, to
  a hammer. What is not an item, like a soldier's own sword, is nothing special.
- **`force`** of what hurt somebody, from the damage. As long as every blow does the
  same damage, it is only ever harder when two land at once, and weaker when there was
  not much left to lose.

### When to render

A fresh take for each play, without delay. In Node, on this Mac:

| Sound                                 | Rendering      |
| ------------------------------------- | -------------- |
| all but the portal, up to 0.6 seconds | 0.04 to 1.1 ms |
| the portal, 1.4 seconds in 3 layers   | 5.5 ms         |
| a spoken line of 3.5 s, in a sketch   | 1.1 ms         |

A phone will be several times slower, and the portal would cost it a frame or
more. So each sound keeps one take ready, and renders the next in idle time once
that has played (`takes.ts`). Sounds with a voice or arguments cannot be rendered ahead, but
they are the short ones, and a line of speech takes about 10 milliseconds at most.

## Creatures

Animals, and whatever else makes noises rather than words, are synthesized too. What
makes us hear a voice is mostly the mouth: two or three pitches at which it resonates,
which move with the vowel. So a layer can have one (`mouth`), with a vowel, where that
slides to, and the size of the throat. It is three filters side by side.

- **The vowels are in a row**, "oo", "oh", "ah", "eh" and "ee", so that one slider has
  them all, and sliding along it sounds like a mouth that opens or closes. A howl goes
  from "ah" to "oo".
- **Pitch and size are separate.** A zombie is big and low, and a lamb can be small and
  low. Slowed samples cannot do that: they get bigger as they get lower.
- **Each kind is hurt in its own way.** Only people say "ugh".
- **The death waker is not a person.** It is made of skin, so it is all bubbles and
  squelches, and never gets a voice. Its summoning sound lasts as long as it shakes.

This was to be done with the voice samples. They are one person's, 0.15 seconds to the
letter, so animals would have sounded like somebody imitating them, and a howl would
have been a tiny loop.

## Voices

**Everybody who talks does so with the same recordings.** That is people, and zombies,
who are people after all: a funky, low and slow variant of the same voice. Zombies have
no sound of their own for that, as it is in the chat: "Braainsss...", "Come closer..."
People say `hit_grunt`, as an "ooow!", "oooof!", "aaah!" or "ouuuch!" in their own voice,
without it showing up in chat.

The recordings are `animalese.wav` from
[animalese.js](https://github.com/Acedio/animalese.js): 26 letters of 0.15 seconds
each. We took the recordings but not the code, which is short and builds WAV files for
`<audio>`. One recording after another sounds choppy, though, like somebody reading out
syllables. `synth/speech.ts` does what it can about that:

- **Smearing.** Each letter goes on under the next one for a while, and into the pause
  between two words.
- **Short consonants.** Most of them were recorded as syllables, such as "buh". They get
  half as long as vowels, and what is left of the "uh" is under the next letter.
- **Air.** There is next to nothing of F, H, S and T in the recordings, which left holes.
  They are made of noise instead.
- **Spelling.** "Where", "nice" and "getting" are said as "were", "nise" and "geting", by a
  handful of rules. It is still babble, and not meant to be understood without the text.
- **Held letters.** Vowels, and letters that are written more than once, go around in the
  middle of the recording. The place to go back from is where the sound is most like what
  it was, which is looked up once for each letter. Zombies need it, for "Braainsss...".
- **Evening out.** The letters are up to 30 decibels apart. They still are not the same,
  which is what gives speech its rhythm, but none of them is lost.
- **Hoarseness** (`grit`): it rattles, 22 to 46 times a second, breathes, and breaks.

| Who          | Pitch   | Also                          |
| ------------ | ------- | ----------------------------- |
| Child        | up 5    | quick                         |
| Woman        | down 2  |                               |
| Old women    | down 3  | slow, a little hoarse         |
| Bully        | down 4  |                               |
| Player       | down 6  | up to 3 either way, by player |
| Men, traders | down 8  |                               |
| Soldier      | down 11 | quick                         |
| Zombie       | down 16 | twice as slow, very hoarse    |

They are in `src/shared/voices.ts`, in semitones from the recordings, which are of a
young woman. The editor has a page to try them out.

### Where a voice comes from

The server gives each entity a `voice`, which is a tweak, and sends it along with
its looks when the entity appears. Nothing is added to the messages that follow:
they already say who they are from.

- **A species' looks are sets of image, names and voice.** They were drawn separately, so
  that a "Grandma" could turn out to be a young man. A set is drawn now, and then a name
  from it. That takes as many random numbers as before, so NPCs go on behaving as they
  did. Chatter and temper are for **NPC profiles**, which are tracked on their own, and
  which these sets can grow into.
- **Each individual differs a little**, by a hash of its eid (`src/entities/voice.ts`). Not
  by its random numbers, for the same reason.
- **Your own client is told your voice** when you join, since it never learns your
  eid.
- **What an entity is up to is another tweak.** Those that flee or give chase yell:
  louder, higher and quicker. Tracked on its own, and not built.

### Speech

Chat is spoken, 52 ms to the letter, by whoever is within 10 tiles, which is how
far chat is shown. It fades twice as fast as other sounds do on the way there.

- A question rises at the end, and anything else falls. Each letter is a little higher or
  lower than it should be. Capitals and exclamation marks are louder, but not the
  capital at the start of a word.
- Two voices at once at most, the nearest first (`turns.ts`). A new line from the same
  speaker cuts off the last, and so does a blow.
- Nobody talks for more than 2.5 seconds. Longer lines shorten each word to its first
  and last letter, and fade out after that. Players can send 2,000 characters, which
  would otherwise be well over a minute.
- Accents are dropped, and letters outside A to Z are mapped onto them, so that no
  language is silent. Digits are too.
- The server's own replies and slash commands are not spoken.

### Size and format

Ogg Opus at 24 kbit/s is 12 KB, against 172 KB for the WAV. It is `letters.ogg` in
`src/client/`, and is compiled into the bundle by esbuild's `binary` loader.

Chrome 156, Firefox 162 and Safari 26's engine all decode it, on this Mac, and the
letters are where they should be. In MP3, Safari has them 13 ms late, so Opus is
right for more than its size. I found no reliable word on which Safari was the first
to do this. A browser that cannot decode it does without voices, with one warning in
the console, and plays the layers of `hit_grunt`.

The recordings are © Josh Simmons, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). That asks for credit
and a note that we changed them, in `LICENSE.md` and somewhere a player can find,
which is at the bottom of the sound editor.

## Places

Each type of region has a scene, in `places.ts`:

| Region      | Echo                       | Music                               | Always there | Now and then                      |
| ----------- | -------------------------- | ----------------------------------- | ------------ | --------------------------------- |
| Field       | none                       | as it is                            | a light wind | birds                             |
| House, shop | very short, boxy           | muffled, as if from outside         | nothing      | nothing                           |
| Dungeon     | long and dark, 1.8 seconds | faint and very low, almost a rumble | a low rumble | drips, and quiet stones and moans |

- **Echo** is a `ConvolverNode` whose impulse is made of fading noise (`echo.ts`), so
  there is no file for it either.
- **The old echo rings out** while the new one starts, so the portal sound trails
  off behind you.
- **The same music everywhere**, filtered. That gives each place its own mood out of
  one track.
- **`level` has a `kind`** for the client to know the type of region. Before it only
  got a tileset, which houses and shops share.
- **Indoors makes no noise of its own.** That is for whoever is in there: what they
  say, and their footsteps.

**Ambience** is played by each client on its own, and no two players hear the same
drip. A drip is an ordinary patch at a random spot around you, so it gets its echo and
its direction for free. What is always there is a loop of filtered noise, that comes
and goes on two slow waves.

**Footsteps** are made up by each client as well, out of what it knows anyway: who is
moving, and what type they are. `footsteps.ts` has a list of how each type walks, and
whoever is not in it is silent. The ground is one sound for each kind of region, to
which the weight of the walker and what is on their feet are tweaks. Starting to walk
puts a foot down within a third of a step, and stopping in between never makes them
come faster. They carry 10 tiles. In a crowd, steps that fall together are heard as one,
but your own are never left out, since a gap in those would stand out.

One sound for each tile, so that paving and grass differ, can follow once the terrain
has settled. It only changes where `sound.ts` looks up the ground.

**Rain** is the same: a loop of noise and many small drops, and muffled indoors. The
sound is easy. But rain has to be the same for everybody and be seen as well as heard,
so it needs weather on the server first, which is a project of its own.

**Distance** does more than turn the volume down. Far sounds also lose their highs,
and a `StereoPannerNode` puts them to the left or right, though never into one ear
alone.

## Hearing

What the canvas does for the eyes, this does for the ears. Each effect is a setting
for a fixed row of nodes at the end (`mixer.ts`), which are always there and usually
neutral, so that going from one to another is a glide. The numbers are in `hearing.ts`.

| Effect       | On screen           | To the ears                                         |
| ------------ | ------------------- | --------------------------------------------------- |
| `flip`       | upside down         | sounds play backwards, and wobble on a slow sine    |
| `blindness`  | nearly black        | sharper: you hear further, and the music steps back |
| `drained`    | washed out          | thin, quiet and distant, with a little reverb       |
| `invincible` | you, in odd colours | bright and doubled                                  |
| Low health   | shaking hearts      | muffled, with a heartbeat                           |
| Death        | particles           | everything drops away for a second                  |

Backwards means that the samples of a take are reversed when it is taken from those
that are ready. The music and the noise only wobble.

Potions used to last 1 to 2 seconds, which is hardly time to notice any of this. Now it
is 6 to 12.

A spectator hears what the player does: effects already reach them, and health is
kept from them on purpose, so they get no heartbeat.

## The editor

`/editor/sounds`, for everybody, in production too. The server only hands out the
page. Nothing is ever sent back, so there is nothing to protect.

- Pick a sound by its name in the game, and change any layer with sliders. It plays
  on every change.
- **Start over from** something typical, such as a whoosh or a creak, and **Nudge**,
  which moves everything slightly. That is a better way to find something than
  randomizing, though "Anything" is there as well.
- **Play five** in a row, to hear whether the variation is too much or too little.
- **Undo** and **Redo**, across all sounds.
- **Changes stay in the browser**, and only the person who made them hears them. A
  game that is open in another tab takes them over at once. Only what differs from
  the game is remembered, so the rest keeps up with it.
- **Save to a file** gives all sounds as JSON. For one of us, that file replaces
  `patches.json` in the source. For a player, it is a set of sounds to keep or to
  pass on, and **Load a file** puts it back. It may hold only some of the sounds.
- A file is checked before it is used: numbers are kept within their limits, unknown
  names are ignored, and anything else is refused with the reason.

- **Listening** is how it sounds to a player: in which place, under which potion, from
  how far to the left or right, from whom, and with how much weight or force.
- **Voices**, at the top of the list, says any line in any voice, with sliders for what a
  voice is made of. That is only to try them out. They come from the server, so what is
  found there goes into `src/shared/voices.ts` by hand.

The game's settings can load such a file as well, and go back to the game's own sounds.
Both read it with `readFile` in `gamePatches.ts`.

## Volume

The [settings](mobile-ui.md#settings) have a level for music and one for everything
else, which is sounds, voices and ambience. **M** mutes all of it, and so does a button
in the settings. The browser remembers them.

Levels go from 0 to 10, and multiply by `(level / 8)²`, so that each step sounds about as
large as the last. 8 is where they start, and changes nothing. Voices and ambience each
have a node of their own in `mixer.ts`, should they ever need a level of their own.

A limiter at the end keeps ten zombies from clipping, at most 24 sounds play at
once, and the same sound cannot start twice within 40 ms.

## What changes in the protocol

With step 3 `level` got a `kind`, the type of region. With step 4:

- An entity got `voice`.
- `sound` got `args`.
- **Sounds of your own come from `"local"`** rather than from nobody. They were sent
  from nobody so that your own client would hear them as well, but then nobody could
  tell whose voice it was.
- Your own grunt is announced like any other, with its `force`. Before, your client
  guessed it from your health.

## In what order

Each step is worth having without the next.

1. **Synth and editor. Done.** All sounds that are not voices have patches, beeps are
   gone, and M mutes.
2. **Creatures. Done.** Layers can have a mouth, which makes grunts, bleats and howls.
   Animals and the undead no longer grunt like people. The recordings
   and everything that loaded them are gone.
3. **Places and hearing. Done.** Echo, direction, ambience, filtered music, potions,
   reversed sounds, low health and death.
4. **Who is speaking. Done.** The recordings, voices from the server, spoken chat, groans
   and grunts, and arguments.

### Tests

Rendering uses `Math.random()`, so tests are about what holds for every take. For
every patch: no invalid samples, no clipping, silent at the end, and not too long, also
with the largest tweaks. Every type of region has a scene, or it does not compile.
Speech is tested with plain tones in place of the recordings, which only a browser can
decode. What the nodes do can only be checked in a browser, and what any of it sounds like
only by ear, so both go into `test/SMOKE.md`.

## Other ideas

Tracked on their own:

- **Footsteps by tile**, instead of by kind of region. After the graphics are redone,
  which will change the tiles they depend on.
- **Potion of helium**: an effect that is a tweak to your own voice, which everybody
  hears.
- **Bottles of booze**, which slow your speech down, pitch it a little lower, and make
  your screen wobble.
- **Yelling** by whoever flees or gives chase, as above.

Not tracked, and cheap once the above is there:

- **Picking up several things quickly** climbs a scale, one note each.
- **Portals hum**, and wells and water can be heard, from where they are. These also
  come from the level.

## Considered, and left out

- **jsfx itself.** All of it is 5 KB compressed, where the renderer is 1. It builds its
  generators with `new Function`, opens an audio context on load, and has one layer
  per sound. The settings are worth copying, and are.
- **Web Audio nodes for the sounds too**, instead of rendering samples. That is less
  work for the CPU, but only runs in a browser, so nothing could be tested, and
  noise and held letters need samples anyway.
- **The same variation for everyone**, by sending a seed. Nobody can compare, and it
  does not matter.
- **Working out voices in the client**, from the image. No protocol change, but two
  lists to keep in step, and no way for a potion or a quest to change a voice.
