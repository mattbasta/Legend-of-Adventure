import { describe, it } from "node:test";
import * as assert from "assert";

import { Peaceful } from "../src/entities/components/dispositions/peaceful.ts";
import { Person, type PersonTraits } from "../src/entities/person.ts";
import { Event, EventType } from "../src/events.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

const TOWN_TALK = [
  "Goodness gracious, look at the clouds!",
  "Where are you from, partner?",
  "This place stinks.",
  "I'm late for a board meeting!",
  "Where did I leave my khakis?",
  "No more questions.",
  "Don't you have somewhere to be?",
  "Look at this mess!",
  "Big money, big women, big fun.",
  "Get out of here, geodude",
];

const ORDINARY: PersonTraits = {
  health: 100,
  size: [1, 1],
  speed: 0.001,
  proto: "avatar",
  image: "homely1",
  nametag: "Pat",
  hurtParticle: "bloodspatter",
  disposition: new Peaceful(),
};

/** A person with nothing of their own but what they have to say. */
class Townsperson extends Person {
  override get type(): EntityType {
    return EntityType.homely;
  }

  protected override getTraits(): PersonTraits {
    return ORDINARY;
  }
}

class OneLiner extends Townsperson {
  protected override getTraits(): PersonTraits {
    return { ...ORDINARY, phrases: ["Hello."] };
  }
}

class Taciturn extends Townsperson {
  protected override getTraits(): PersonTraits {
    return { ...ORDINARY, phrases: [] };
  }
}

const place = (region: FakeRegion, person: Person): Person =>
  region.place(person, 50, 50);

/** What a person has said since the test began, less the name in front. */
const remarksOf = (region: FakeRegion, { eid }: Person): string[] =>
  region
    .eventsOfType(EventType.CHAT)
    .filter((event) => event.origin?.eid === eid)
    .map(({ body }) => {
      const [, name, remark] =
        /\n<span class="nametag">(.*):<\/span> (.*)$/.exec(body) ?? [];
      assert.strictEqual(name, "Pat", body);
      return remark!;
    });

describe("Person", () => {
  it("draws its phrases once, at spawn, and sticks to them", () => {
    const repertoires = Array.from({ length: 20 }, (_, seed) => {
      const region = new FakeRegion({ seed });
      const person = place(region, new Townsperson(region));

      // Long enough to get through any repertoire several times over.
      region.advance(20 * 60_000);
      const early = remarksOf(region, person);
      region.advance(20 * 60_000);
      const late = remarksOf(region, person).slice(early.length);

      const drawn = [...new Set(early)].sort();
      assert.deepStrictEqual([...new Set(late)].sort(), drawn);
      assert.ok(drawn.every((remark) => TOWN_TALK.includes(remark)));
      return drawn;
    });

    // Each phrase is a coin flip, so on average half of them make it.
    const sizes = repertoires.map(({ length }) => length);
    const average = sizes.reduce((a, b) => a + b) / sizes.length;
    assert.ok(average > 4 && average < 6, `${average} phrases on average`);
    assert.ok(new Set(repertoires.map(String)).size > 15, "all much the same");
    assert.deepStrictEqual(
      [...new Set(repertoires.flat())].sort(),
      [...TOWN_TALK].sort(),
    );
  });

  it("says nothing, ever, if the draw came up empty", () => {
    let talkers = 0;
    const PEOPLE = 100;
    for (let seed = 0; seed < PEOPLE; seed++) {
      const region = new FakeRegion({ seed });
      const person = place(region, new OneLiner(region));

      region.advance(15_000);
      const early = remarksOf(region, person).length;
      region.advance(60_000);
      const late = remarksOf(region, person).length;

      // Either they had the line from the start or they never get it.
      assert.strictEqual(early > 0, late > 0, `seed ${seed}`);
      talkers += late > 0 ? 1 : 0;
    }
    assert.ok(
      talkers > PEOPLE * 0.35 && talkers < PEOPLE * 0.65,
      `${talkers} of ${PEOPLE} had something to say`,
    );
  });

  it("says nothing if its species has no phrases", () => {
    for (let seed = 0; seed < 20; seed++) {
      const region = new FakeRegion({ seed });
      place(region, new Taciturn(region));
      region.advance(5 * 60_000);
      assert.deepStrictEqual(region.eventsOfType(EventType.CHAT), []);
    }
  });

  it("speaks every 4 to 14 seconds, the first time included", () => {
    const region = new FakeRegion();
    const person = place(region, new Townsperson(region));
    const gaps: number[] = [];
    let last = 0;
    let said = 0;

    while (region.now < 30 * 60_000) {
      region.tick();
      const count = remarksOf(region, person).length;
      if (count === said) {
        continue;
      }
      assert.strictEqual(count, said + 1, "one remark at a time");
      gaps.push(region.now - last);
      last = region.now;
      said = count;
    }

    assert.ok(gaps.length > 100, `only spoke ${gaps.length} times`);
    assert.ok(Math.min(...gaps) >= 4_000);
    assert.ok(Math.max(...gaps) <= 14_000 + TICK_MS);
    // And not merely inside the range, but spread across it.
    assert.ok(Math.min(...gaps) < 5_000 && Math.max(...gaps) > 13_000);
  });

  it("speaks from where it is standing", () => {
    const region = new FakeRegion();
    region.place(new Townsperson(region), 12, 34);
    region.advance(15_000);
    assert.match(region.eventsOfType(EventType.CHAT)[0]!.body, /^12 34\n/);
  });

  // Replying is a documented parity gap: see docs/entity-system.md.
  it("does not answer when spoken to", () => {
    const listen = (interrupt: (region: FakeRegion) => void) => {
      const region = new FakeRegion();
      const person = place(region, new Townsperson(region));
      region.addDummy({ eid: "p1", type: EntityType.player, x: 51, y: 50 });
      for (let i = 0; i < 60; i++) {
        interrupt(region);
        region.advance(1_000);
      }
      return remarksOf(region, person);
    };

    const undisturbed = listen(() => {});
    assert.ok(undisturbed.length > 0);
    assert.deepStrictEqual(
      listen((region) =>
        region.broadcast(
          new Event(EventType.CHAT, "51 50\nHello there!", { eid: "p1" }),
        ),
      ),
      undisturbed,
    );
  });
});
