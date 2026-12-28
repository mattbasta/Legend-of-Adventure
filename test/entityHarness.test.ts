import { describe, it } from "node:test";
import * as assert from "assert";

import { Entity } from "../src/entities/entity.ts";
import { Sheep } from "../src/entities/species/sheep.ts";
import type {
  AttackEvent,
  DepartedEvent,
  EntityDescription,
  HeardEvent,
  RegionView,
  Sighting,
} from "../src/entities/types.ts";
import { EventType } from "../src/events.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion, TICK_MS } from "./support/fakeRegion.ts";

/** The smallest possible entity: reports what reaches it, does nothing else. */
class Probe extends Entity {
  readonly handled: string[] = [];
  seen: readonly Sighting[] = [];

  override get type(): EntityType {
    return EntityType.sheep;
  }

  override describe(): EntityDescription {
    return {};
  }

  /** Queued in the reverse of the order they should be handled in. */
  queueOneOfEach(): void {
    const at = { source: "someone", x: this.x, y: this.y };
    this.inbox.pushHeard({ ...at, message: "hello" });
    this.inbox.pushAttack({ ...at, blow: { damage: 1, weapon: null } });
    this.inbox.pushDeparted({ source: "someone" });
  }

  override tick(now: number, view: RegionView): void {
    super.tick(now, view);
    this.seen = this.look(view, 10);
  }

  protected override onDeparted(events: readonly DepartedEvent[]): void {
    this.handled.push(`departed x${events.length}`);
  }
  protected override onAttack(events: readonly AttackEvent[]): void {
    this.handled.push(`attack x${events.length}`);
  }
  protected override onHeard(events: readonly HeardEvent[]): void {
    this.handled.push(`heard x${events.length}`);
  }
}

describe("FakeRegion", () => {
  it("runs scheduled tasks on its own clock, on the first tick due", () => {
    const region = new FakeRegion();
    const probe = region.place(new Probe(region), 50, 50);
    const ranAt: number[] = [];
    probe.schedule(() => ranAt.push(region.now), 250);

    region.advance(200);
    assert.deepStrictEqual(ranAt, []);

    region.advance(1000);
    assert.deepStrictEqual(ranAt, [300]);
  });

  it("calls off a scheduled task by its ID, and only that one", () => {
    const region = new FakeRegion();
    const probe = region.place(new Probe(region), 50, 50);
    const ran: string[] = [];
    const first = probe.schedule(() => ran.push("first"), 100);
    const second = probe.schedule(() => ran.push("second"), 200);
    probe.schedule(() => ran.push("third"), 300);

    region.tick();
    probe.unschedule(first); // Too late, and harmless.
    probe.unschedule(second);
    region.advance(1000);

    assert.deepStrictEqual(ran, ["first", "third"]);
  });

  it("lets a task call off others that are due on the same tick", () => {
    const region = new FakeRegion();
    const probe = region.place(new Probe(region), 50, 50);
    const ran: string[] = [];
    // Whichever goes first calls off the rest.
    const ids = ["a", "b", "c"].map((name) =>
      probe.schedule(() => {
        ran.push(name);
        ids.forEach((id) => probe.unschedule(id));
      }, 100),
    );
    probe.schedule(() => ran.push("later"), 200);

    region.advance(1000);

    assert.deepStrictEqual(ran, ["c", "later"]);
  });

  it("drops scheduled tasks along with the entity", () => {
    const region = new FakeRegion();
    const probe = region.place(new Probe(region), 50, 50);
    let ran = false;
    probe.schedule(() => (ran = true), 250);

    probe.remove();
    region.advance(1000);

    assert.strictEqual(ran, false);
    assert.strictEqual(region.has(probe.eid), false);
  });

  it("covers tasks a species schedules while being constructed", () => {
    const region = new FakeRegion();
    region.place(new Sheep(region), 50, 50);
    const bleats = () =>
      region
        .eventsOfType(EventType.SOUND)
        .filter((event) => event.body.startsWith("bleat:"));

    region.advance(8_000 - TICK_MS);
    assert.strictEqual(bleats().length, 0, "a sheep rests 8s before bleating");
    region.advance(12_000 + TICK_MS);
    assert.ok(bleats().length >= 1, "expected a bleat within 20s");
  });

  it("replays identically for a seed and differently for another", () => {
    const rolls = (seed: number) => {
      const region = new FakeRegion({ seed });
      return [new Probe(region), new Probe(region)].map((probe) =>
        probe.rng.uniform(),
      );
    };

    assert.deepStrictEqual(rolls(1), rolls(1));
    assert.notDeepStrictEqual(rolls(1), rolls(100));
    assert.notStrictEqual(rolls(1)[0], rolls(1)[1]);
  });

  it("holds one view still for a whole tick", () => {
    const region = new FakeRegion();
    const dummy = region.addDummy({ eid: "p1", type: "player", x: 1, y: 0 });
    const view = region.view();
    dummy.x = 30;

    assert.strictEqual(
      view.find("p1", { x: 0, y: 0, width: 1, height: 1 })?.distance,
      1,
    );
    assert.strictEqual(
      region.view().find("p1", { x: 0, y: 0, width: 1, height: 1 })?.distance,
      30,
    );
  });

  it("starts out as open ground, and takes a hitmap", () => {
    const region = new FakeRegion();
    assert.ok(region.hitmap.fits(50, 50, 1, 1));
    region.hitmap.set(50, 49);
    assert.ok(!region.hitmap.fits(50, 50, 1, 1));
  });
});

describe("Entity", () => {
  it("looks around without seeing itself", () => {
    const region = new FakeRegion();
    const probe = region.place(new Probe(region), 50, 50);
    const neighbour = region.place(new Probe(region), 53, 50);
    region.addDummy({ eid: "p1", type: "player", x: 51, y: 50 });
    region.addDummy({ eid: "far", type: "player", x: 70, y: 50 });

    region.tick();

    assert.deepStrictEqual(
      probe.seen.map(({ eid, distance }) => ({ eid, distance })),
      [
        { eid: "p1", distance: 1 },
        { eid: neighbour.eid, distance: 3 },
      ],
    );
  });

  it("handles departures, then attacks, then speech", () => {
    const region = new FakeRegion();
    const probe = region.place(new Probe(region), 50, 50);
    probe.queueOneOfEach();

    assert.deepStrictEqual(probe.handled, [], "nothing runs between ticks");
    region.tick();
    assert.deepStrictEqual(probe.handled, [
      "departed x1",
      "attack x1",
      "heard x1",
    ]);

    region.tick();
    assert.strictEqual(probe.handled.length, 3, "a batch is handled once");
  });
});
