# Entity system design

**Status: directional.** This records the shape phases 5 and 6 should be built
to, and the reasoning behind it. It supersedes the hook-chain framework that
landed in phase 4 (`c76423f`). It is not a finished spec — open questions are
listed at the end, and details are expected to move during implementation.

## Why this is being redesigned

The lineage matters, because the current code is a port of a workaround.

The **Python** original used plain classes with real multiple inheritance:
`class SentientAnimat(Harmable, Animat)`, `class Zombie(EvilDoer,
HostileAnimat)`, `class NPC(AnimatSprite, SentientAnimat, MarkovBot)`. Real
methods, real `super()`, Python's MRO resolving the diamonds.

The **Go + otto** port could not do multiple inheritance in the embedded JS
interpreter, so `resources/entities/framework.js` reimplemented Python's MRO
by hand: a global registry of method chains keyed by string, with `sup()`
standing in for `super()`.

**Phase 4** ported that faithfully — including its accidents. The result is
30 string-keyed hooks in `src/entities/npc/hooks.ts` dispatched through
`trigger(name, ...)`, of which a census found 7 declared-and-called with zero
implementations, 1 implemented but never called (`getPreferredBehavior`, dead
in the otto original too), and roughly 12 that are static species data rather
than behavior. `bloodspatter` is a hook whose entire job is choosing a
particle name. `say()` reads a `nametag` hook that nothing implements while
species keep their nametag somewhere else — a latent bug that would surface
the moment town NPCs start talking.

TypeScript does not have otto's constraint. The workaround can go.

## What the architecture is actually for

Two previous implementations died of performance, in different ways:

- **Python** was simply too slow (Python 2, ~20 years ago, and the code
  quality of a student project).
- **Go** was meant to fix that with concurrency, but every entity ran on its
  own goroutine and clock. The complexity produced an explosion of events —
  entities spamming each other faster than they could be drained — and the
  server bogged down the same way.

The Node design has three goals in response, stated when the port began:

1. Events can be handled **in batches**, so redundant ones collapse. (Never
   implemented.)
2. **Explicit game ticks**, so no entity runs at its own speed and one fast
   entity cannot flood the rest.
3. Avoid the overhead of crossing into and out of a scripting environment.

(3) is done — behaviors are TypeScript. (2) is done — `Region` ticks every
100ms. (1) is the outstanding one and drives much of what follows.

## Principles

- **Single inheritance in the entity tree.** Capabilities live in components,
  so no diamond forms, so `super.onAttacked(events)` is ordinary typed method
  interception. That is the Koa-middleware property, for free, with
  go-to-definition.
- **No string-keyed dispatch.** Handlers are real methods. Event payloads are
  discriminated unions.
- **Dispatch is total.** No `ReturnType | undefined`, no `?? 20` fallbacks
  papering over an unimplemented hook.
- **Data over classes** wherever a distinction is really a constant.
- **Push only what is discrete.** Continuous state is pulled.

## Entity tree

```
Entity                     eid, position, size, region membership, schedule()
├─ Item                    picked up on proximity, though not at once by
│                          whoever threw it; does not move
├─ Prop                    Chest, Pot — static; self-destructs when hit
└─ Animat                  moves under its own power; movement + vitals
    ├─ Player              socket-driven; movement is client-authoritative
    └─ Sentient            perceives, attends, decides
        ├─ Animal          Sheep, Wolf
        ├─ Undead          Zombie, DeathWaker
        └─ Person          Child, Bully, Homely, Trader, Soldier
```

`Animat` is the seam where movement stops and cognition starts, mirroring the
Python lineage where `Animat` and `SentientAnimat` were distinct. Nothing sits
at that layer by itself today apart from the player — a drifting projectile or
a driverless cart would.

**The player stops at `Animat` deliberately.** It moves and it can be hurt, so
it wants movement and vitals; but its decisions arrive over a socket, and
subclassing `Sentient` would hand it a `Behavior` and an `Attention` that
could inject decisions into a call chain that should be entirely
client-driven.

It differs from other `Animat`s in a few more ways, all in
`src/entities/player.ts`:

- **It passes on what it hears.** `receive()` forwards each event to the socket
  as well as filling the inbox. The exception is a blow, since clients only
  care what came of it. Its own client is told about it directly, under the name
  `local`, because broadcasts skip their origin.
- **Its client says where it is**, but only when it turns or stops. In between
  the server walks it on at the same speed, which is what hunters go by. It may
  go right up to the edge of a level, where creatures may not.
- **Its updates carry only its position**, not its description as well.
- **It changes regions.** That takes `region.remove(player)` and not
  `player.remove()`, which is for good. Whatever is in the inbox stays behind.
- **It does not leave when it dies.** Its belongings scatter like any creature's
  drops, stopping at walls (`Hitmap.push`), and it wakes up in the spawn region
  in full health. There is no `DEATH` event, on which clients would remove it.
- **God mode is `vitals.immortal`**: health runs down to nothing, as in Go, but
  that is not fatal. It counts as a death if god mode ends at zero, so the
  player gets one heart back.

`schedule(cb, ms)` lives on `Entity`. Everything uses it — item despawns,
sheep bleats, wolf howls, zombie groans — so there is nothing to gain by
lifting it into a component.

## Components

| Component     | Base                   | Specializations                               | Attached at        |
| ------------- | ---------------------- | --------------------------------------------- | ------------------ |
| `Movement`    | `WalkingMovement`      | (`FlyingMovement`, if ether lands)            | `Animat`           |
| `Vitals`      | `Vitals`               | —                                             | `Animat`           |
| `Disposition` | `Disposition`          | `Peaceful`/`Hostile`/`Inert`, …               | `Animat` (traits)  |
| `Pathing`     | `VectorFieldPathing`   | `AStarPathing`                                | `Sentient`         |
| `Behavior`    | `SentientBehavior`     | `ChildBehavior`, `GuardBehavior`, `Summoner…` | `Sentient`         |
| `Attention`   | `Attention`            | —                                             | `Sentient`         |
| `Speech`      | `Speech` (output only) | `ConversationalSpeech` (in + out)             | `Undead`, `Person` |
| `Inventory`   | existing `Inventory`   | —                                             | `Player`, `Chest`  |

Disposition is the one component an entity does not construct. It arrives in
the species' traits record, which is a module-level constant — so **every
sheep in the world shares one `Peaceful` instance**. Dispositions must
therefore stay stateless: they answer questions about a sighting, and anything
they would want to remember belongs in the asking entity's `Attention` or
`Behavior`. Nothing else in the table is shared this way.

Three Python diamonds dissolve into this table, which is the main evidence
that the split is cut in the right place:

| Python                                         | Becomes                          |
| ---------------------------------------------- | -------------------------------- |
| `SentientAnimat(Harmable, Animat)`             | `Vitals` + `Movement` components |
| `NPC(AnimatSprite, SentientAnimat, MarkovBot)` | `Speech` component               |
| `Zombie(EvilDoer, HostileAnimat)`              | the set of types `Hostile` hunts |

**Speech is split by direction.** Zombies emit text on a timer but neither
hear nor understand it, so the base `Speech` is output only. People converse,
so `ConversationalSpeech` adds input. Nothing implements the input half yet —
see "Known parity gaps" below.

**Props have no `Vitals`,** because they are not alive. Chests and pots have
never had hit points — they react to a blow that lands inside their hitbox by
dropping their contents or spawning what they hold, and then remove
themselves. Giving them a health bar would be modelling a hack: a notion of
"health" bolted onto something that was never alive. A prop handles the attack
event and self-destructs on the right hit, and that is the whole story.

**Pathing is a real split.** `npc.js` overrode direction-finding to prefer
full A\* while animals used the vector field; that override becomes a
different component rather than a method interception.

## Disposition is a collaborator, not a base class

The otto `hostile` / `neutral` / `peaceful` mixins contain almost nothing:
`hostile` is `doesAttack: true`, `attacked → chase`, `seenEntity → chase`;
`neutral` is the same minus `seenEntity`; `peaceful` is `attacked → flee`.

The bully proves this cannot be a layer of the entity tree. It is declared
`['npc', 'peaceful']` yet implements `seenEntity → chase` filtered to
children: a peaceful thing that hunts one specific type. The child is its
mirror image — peaceful, and additionally terrified of bullies on sight. Both
are "peaceful, plus a reaction to seeing one particular thing", and
"peaceful" and "hunts children" are not two points on one axis.

So disposition is a small hierarchy of its own, off to the side, answering
two questions:

```ts
abstract class Disposition {
  /** Whether seeing anything can change this entity's mind at all. */
  abstract readonly watchful: boolean;
  /** How seeing `ref` makes us feel, or null for indifference. */
  abstract regards(ref: Sighting): Reaction | null;
  /** The mood to adopt on being hurt, or null to carry on regardless. */
  abstract threatened(attacker: EntityId): Reaction | null;
}
```

Between them these cover every `seenEntity` and `attacked` hook the otto
species wrote, and no species implements either one: the behavior asks the
two questions and the disposition answers them.

`Reaction` is `Extract<Mood, { kind: "chasing" | "fleeing" }>` — the subset of
moods another entity can provoke, since drifting and standing still are things
an entity decides on its own, never things it decides _about_ someone.
Returning a mood rather than a string keeps the switch that consumes one
exhaustive, and narrowing to two arms stops that switch growing a meaningless
"seeing you makes me wander" case.

`watchful` is a flag rather than an empty `regards` purely for economy: most
entities in a region are sheep, and a sheep that reacts to nothing it sees
should not scan its surroundings every tick.

| Species     | Disposition         | watchful | regards               | threatened |
| ----------- | ------------------- | -------- | --------------------- | ---------- |
| Sheep       | `Peaceful`          | no       | —                     | flee       |
| Wolf        | `Hostile`           | yes      | chase all but wolves  | chase      |
| Zombie      | `Hostile`           | yes      | chase all but undead  | chase      |
| Child       | `Skittish("bully")` | yes      | flee bullies in range | flee       |
| Bully       | `Bullying("child")` | yes      | chase children        | flee       |
| Player      | `Inert`             | no       | —                     | —          |
| Death waker | `Peaceful`          | no       | —                     | flee       |
| Soldier     | `Hostile`           | yes      | chase wolves, undead  | chase      |
| Homely      | `Peaceful`          | no       | —                     | flee       |
| Trader      | `Peaceful`          | no       | —                     | flee       |

`Hostile` takes the set of types it hunts, which is each species' own business.
For wolves and zombies that is `everyoneBut` their own kind, which leaves out
what was never alive (`INANIMATE_TYPES`) as well. Soldiers list their enemies.

Two more traits say how a species fights, since not all of them do it alike:

| Species | `fleesBelow` (share of health) | `grudgeMs` |
| ------- | ------------------------------ | ---------- |
| Wolf    | 0.3                            | 5,000      |
| Zombie  | never flees                    | 2,500      |
| Soldier | 0.25                           | no limit   |

- **`fleesBelow`** turns a chase into a flight: hurt when it has less than this
  left, a creature runs from whoever hurt it. Once it has got away it is back to
  its old self, wounds and all.
- **`grudgeMs`** is how long it chases something it would not hunt on sight,
  counted from the first blow. More blows from the same one do not extend it, or
  two that keep hitting each other would go on until one ran or died. It never
  applies to prey.

Both are read by `SentientBehavior`, because dispositions are stateless and
neither a clock nor health is theirs to know.

`Skittish` and `Bullying` are both a dozen lines extending `Peaceful`, and
differ only in which `Reaction` they return. What makes the bully a bully
rather than a hostile is the half it does _not_ override: `threatened` still
returns `FLEEING`, so the moment something fights back, it runs.

Soldiers additionally retaliate on a _witnessed_ attack within 50 tiles, by
anyone at all, unless the attacker wields a soldier weapon. That is friendly-fire
suppression, and it fits neither question above — it reacts to an event, not
to a sighting or to being hurt. It belongs in a `GuardBehavior` override of
`threatened(events)`, which already receives every blow struck nearby whether
or not it landed. Only blows that carry damage count, so a bully's tickling is
nobody's business.

## Perception is pulled, not pushed

Position updates are **state, not events**. The region already holds
authoritative positions, so a behavior asks at tick time rather than being
told continuously:

```ts
interface RegionView {
  entitiesWithin(from: Body, radius: number): readonly Sighting[];
  find(eid: EntityId, from: Body): Sighting | null;
}
```

Both take the body that is looking rather than a point, because an entity's
position is its bottom left corner, and distances are measured from middle to
middle. Sums like that live in `src/geometry.ts`; nothing should do them by
hand.

This deletes the largest event category outright instead of deduplicating it,
and it removes the O(n²) fan-out where every entity broadcasts movement to
every other entity every tick.

This only works _because_ of explicit ticks. Under Go's model — every entity
on its own clock — pulling would have produced torn snapshots of a world
mutating underneath the reader. Ticks are what make a consistent read
possible.

## Batched event handlers

Discrete events (attacks, speech, departures, spawns) still arrive as events,
because each one matters individually. They are queued, grouped by type, and
delivered **as a batch, once per tick**, with the entity deciding what to do
with the whole set:

```ts
abstract class Sentient extends Animat {
  protected onDeparted(events: readonly DepartedEvent[]): void {}
  protected onAttacked(events: readonly AttackedEvent[]): void {}
  protected onWitnessedAttack(events: readonly WitnessedAttackEvent[]): void {}
  protected onHeard(events: readonly HeardEvent[]): void {}
  protected onDecide(now: number, view: RegionView): void {}

  override tick(now: number, view: RegionView) {
    const batch = this.inbox.drain();
    if (batch.departed.length) this.onDeparted(batch.departed);
    if (batch.attacked.length) this.onAttacked(batch.attacked);
    if (batch.witnessed.length) this.onWitnessedAttack(batch.witnessed);
    if (batch.heard.length) this.onHeard(batch.heard);
    this.onDecide(now, view);
  }
}
```

Dispatch is a hand-written switch, not a lookup table, so there are no
strings anywhere and the ordering is explicit and reviewable.

**Order is deliberate.** Departures first, so nothing downstream acts on an
entity that has already left. Attacks next, because being hit is the most
urgent stimulus and should clobber whatever the entity was attending to.
Witnessed attacks, then speech, in descending urgency. The decision runs last,
with all state settled.

**Why batching is the point, not a nicety.** It is the only shape that lets a
handler be exhaustive about consequences and selective about attention in the
same breath:

```ts
protected override onAttacked(events: readonly AttackedEvent[]) {
  for (const e of events) this.vitals.apply(e.blow);      // all of them hurt
  this.attention.focus(nearestOf(events).attacker);        // one gets noticed
}
```

One-at-a-time dispatch structurally cannot express that difference. Attention
filtering delegates to the behavior, so policy stays in one place while the
handler stays overridable:

```ts
protected override onHeard(events: readonly HeardEvent[]) {
  for (const e of this.behavior.filterAttention(events)) {
    this.speech.hear(e);
  }
}

// on Behavior:
filterAttention<E extends { source: EntityId }>(events: readonly E[]): readonly E[];
```

**Collapse policy is per type**, and lives in the inbox:

| Type      | Policy                                       |
| --------- | -------------------------------------------- |
| sightings | not events at all — pulled from `RegionView` |
| attacked  | keep every one; each does damage             |
| witnessed | keep, capped                                 |
| heard     | keep nearest speaker(s), capped              |
| departed  | dedupe by eid                                |

The inbox caps itself per type and drops oldest beyond the cap, so a
pathological broadcaster cannot grow memory without bound. That is the
runaway-event guard the Go version lacked, made explicit rather than hoped
for.

## Where validation belongs

Inbound **wire** frames are parsed with Zod, at the boundary, today:
`src/protocol.ts` for client commands and `src/eventParsing.ts` for event
bodies. That is the trust boundary and it stays schema-backed.

Inbox events are **not** parsed. They are built by `Entity.receive()` from an
already-validated wire event plus server-side facts, so a schema there would
be checking our own code's output against our own code's expectations — which
the compiler already does statically, for free. The cost is not the reason:
measured, Zod manages ~8M parses/sec against ~54M object literals, and a busy
region produces a few thousand events/sec. It is simply validating the wrong
thing. A tested translation function catches translation bugs once; a runtime
parse re-checks a settled fact forever.

Two futures would change that, and the design deliberately leaves room:

- **Multiple communicating server instances.** Peers are semi-trusted, so a
  schema genuinely suffices — the risk is version skew, not malice. No
  retrofit is needed: cross-instance traffic would be the same wire frames the
  client speaks, which are already parsed at the existing boundary.
- **Accepting events originated by the player client.** Hostile input, where a
  schema is necessary but nowhere near sufficient: it would happily accept a
  `dak` whose source is another player's eid, or a `ded` for an entity the
  sender does not control. That needs an authorization layer binding every
  event to the connection that sent it. Today the property holds implicitly —
  clients may only send the six verbs in `parseClientCommand`, and the server
  synthesizes every event itself. Giving that up should be a deliberate act.

What keeps both doors open is that inbox payloads are plain, JSON-round-
trippable data. That is not automatic: `Event.origin` used to be a live
`Entity` reference, which made events structurally untransmittable. It is now
`EventOrigin { eid }`. **Keep event payloads free of live object references**,
and a schema can be written mechanically whenever one is wanted.

Validating hand-authored **content** is a separate question with a different
answer. `SpeciesTraits` records are written by hand, and TypeScript checks
their shape but not their values: nothing stops `health: -5`, `size: [0, 0]`,
or an empty `image: []` — which resolves to `undefined` through the
per-instance picker and spawns an entity with no sprite, silently. A schema
validated **once at module load** catches that at startup rather than in-game,
costs roughly ten parses at boot and nothing per event, and matters more as
the species count goes from one to ten.

## Damage is unconditional; targeting is a policy

A deliberate divergence from **both** ancestors, in favour of emergent
behaviour.

In Python, `SentientAnimat._attacked` and `HostileAnimat._attacked` call
`harmed_by(...)` with no species check — which is why wolves hunting sheep
sometimes clipped each other and started a fight. But `EvilDoer` (the `^`
GUID-prefix faction shared by zombies and death wakers) overrode `_attacked`
to _decline damage_ from its own faction, and otto inherited that as an
inline `getType(from) === 'zombie'` check.

Going forward: **damage always lands.** A zombie caught by another zombie's
swing takes it, and may well swing back. Dispositions constrain only
_targeting_ — a zombie never chooses another zombie as a target, nor a wolf
another wolf. Fights between allies become possible again, which is the
behaviour worth having: two wolves after one sheep may fall out over it. They are
quarrels and not duels, thanks to `grudgeMs`.

What a blow is worth follows from the weapon and can be nothing: the bully's
tickling fingers land like any other blow, and take no health. It is still an
attack, so `threatened` is asked as usual and a tickled child runs, but pots and
chests do not break and soldiers do not mind. `damageOf()` in
`src/entities/entity.ts` is where weapons get their worth.

Fights between allies stay accidents because of how a blow works:

- It lands on a **spot**, not on a target: the middle of whatever a creature is
  attacking, or the middle of the player who swings. Every creature whose body
  comes within half a tile of that spot (`ATTACK_WIGGLE_ROOM`) is hit.
- Except by its own pack. Hunters crowd around their prey, so with that much
  leeway every bite would catch all the others. `packLeeway` says how close a
  blow from one of its own kind has to come instead: a quarter of a tile for a
  wolf, and nothing for a zombie, which has to be standing on the spot. It
  applies to nobody else. Prey can be most of a tile further on by the time it
  looks at what hit it, and needs the full half tile to be hit at all.
- A creature strikes from up to a tile away (`HURT_DISTANCE`), which is also as
  far as a player's swing reaches. What can bite you, you can hit.
- It then needs a second and a half (`ATTACK_COOLDOWN_MS`) before the next one,
  as in Python. Go struck on every tick.

There is also a warning in the Python source worth heeding, on
`SentientAnimat._attacked`: _"This should not be overridden if the inheriting
class's `_attacked` implementation harms the entity."_ An informal contract
enforced by nothing. Under this design damage application lives in `Vitals`
and is not an override point at all.

## What survives from phase 4

Roughly half the existing code carries over:

- **Survives**: `pathing.ts` (the vector field, the 8-direction table) becomes
  `VectorFieldPathing`; the host API on `NpcEntity` (`say`, `die`, `schedule`,
  `spawnNearby`, `sendEvent`, `distanceTo`) redistributes onto the entity tree
  and components; the event inbox concept; the Zod parsing layer in
  `eventParsing.ts`; the `FakeRegion` harness in `test/npc.test.ts`.
- **Deleted**: `hooks.ts`, `behavior.ts` (C3 `linearize`), `trigger()`,
  `BehaviorHooks`, and `behaviors/` in its current form.

## Deliberately punted

**Multi-attacker avoidance.** When two entities attack a third, the ideal is
to flee along a path maximising distance from both. That is a large increase
in complexity, particularly for A\*.

The scope is narrower than it first appears: `PathingHelper.stageRepeller`
already accumulates N repellers and sums their vectors, so **vector-field
pathing handles multiple threats today**. Only A\* multi-avoidance is hard.
So the model should keep `fleeing` as a `Set` from the start; animals honour
all of it, and `AStarPathing` degrades to avoiding the nearest threat with a
TODO. No ping-ponging for animals, and no restructuring needed later.

## Known parity gaps

**Conversational NPCs.** Python's NPCs actually held up their end of a
conversation: `NPC` inherited `MarkovBot`, and `on_chat` fed what a player
said into a markov chain to generate a reply. The otto port dropped this for
ten canned phrases, and the TypeScript port inherits that reduction. It is
**not** planned for phase 6 — `ConversationalSpeech` exists as the seam, with
nothing behind it.

Worth saying why it is worth revisiting rather than deleting: when the project
started ~20 years ago a markov chain was about the only way to generate NPC
dialogue at all. The obvious modern implementation is an LLM behind an
OpenAI-compatible endpoint, which `ConversationalSpeech` could call without
anything else in the design changing. That would need care around latency (a
tick-based server cannot block on a network round trip) and around untrusted
player text reaching a model, but the component boundary is the right place
for both.

**Pathing takes one goal at a time.** The vector field's real interface was
_staging_: `stagePathElements` let each layer of the hook chain add attractors
and repellers, and the field summed all of them. `Pathing` collapses that to
`toward(target)` / `away(threats)` / `wander()`, which is far easier to
implement against and covers every case but one — a goal held _while_ fleeing.
The child is the only species that had one: `child.js` staged a homeward
attractor alongside its bully repellers, so a cornered child ran away and
edged back toward the square at the same time. Here the homeward pull applies
only to wandering. If a second case turns up, the fix is to restore staging as
the `Pathing` interface (`step({ attractors, repellers })`) rather than to add
a parameter to `away`.
