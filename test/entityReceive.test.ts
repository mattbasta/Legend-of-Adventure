import { describe, it } from "node:test";
import * as assert from "assert";

import { Entity } from "../src/entities/entity.ts";
import type {
  AttackEvent,
  DepartedEvent,
  EntityDescription,
  EventBatch,
  HeardEvent,
} from "../src/entities/types.ts";
import type { RegionEvent } from "../src/events.ts";
import { EntityType } from "../src/types.ts";
import { FakeRegion } from "./support/fakeRegion.ts";

/** Keeps whatever its handlers were given. */
class Listener extends Entity {
  departed: readonly DepartedEvent[] = [];
  attacks: readonly AttackEvent[] = [];
  heard: readonly HeardEvent[] = [];

  override get type(): EntityType {
    return EntityType.sheep;
  }
  override describe(): EntityDescription {
    return {};
  }

  protected override onDeparted(events: readonly DepartedEvent[]): void {
    this.departed = events;
  }
  protected override onAttack(events: readonly AttackEvent[]): void {
    this.attacks = events;
  }
  protected override onHeard(events: readonly HeardEvent[]): void {
    this.heard = events;
  }

  get pending(): boolean {
    return !this.inbox.empty;
  }

  get batch(): EventBatch {
    const { departed, attacks, heard } = this;
    return { departed, attacks, heard };
  }
}

const NOTHING: EventBatch = { departed: [], attacks: [], heard: [] };

function listen() {
  const region = new FakeRegion();
  const listener = region.place(new Listener(region), 50, 50);
  return { region, listener };
}

/** What a listener makes of one event broadcast by someone else. */
function hear(event: RegionEvent): EventBatch {
  const { region, listener } = listen();
  region.broadcast(event);
  region.tick();
  return listener.batch;
}

const BLOW = {
  type: "attack",
  origin: "p1",
  x: 50,
  y: 50,
  weapon: null,
} as const;
const HELLO = {
  type: "chat",
  origin: "p1",
  x: 48,
  y: 50,
  text: "hello\nthere",
} as const;

describe("Entity.receive", () => {
  it("queues an attack, with where it landed and what struck", () => {
    const blow = { ...BLOW, x: 50.5, y: 49.25, weapon: "wsw.sharp.12" };
    assert.deepStrictEqual(hear(blow), {
      ...NOTHING,
      attacks: [
        {
          source: "p1",
          x: 50.5,
          y: 49.25,
          blow: { damage: 10, weapon: "wsw.sharp.12" },
        },
      ],
    });
  });

  it("queues attacks that miss, leaving the hitbox to the receiver", () => {
    const { attacks } = hear({ ...BLOW, x: 90, y: 90 });
    assert.strictEqual(attacks.length, 1);
  });

  it("queues chat as heard speech, newlines and all", () => {
    assert.deepStrictEqual(hear(HELLO), {
      ...NOTHING,
      heard: [{ source: "p1", x: 48, y: 50, message: "hello\nthere" }],
    });
  });

  it("queues a death or an exit as a departure of its origin", () => {
    for (const type of ["entityDied", "entityRemoved"] as const) {
      assert.deepStrictEqual(
        hear({ type, origin: "p1" }),
        { ...NOTHING, departed: [{ source: "p1" }] },
        type,
      );
    }
  });

  it("reports one departure when something dies and is then removed", () => {
    const { region, listener } = listen();
    region.broadcast({ type: "entityDied", origin: "p1" });
    region.broadcast({ type: "entityRemoved", origin: "p1" });
    region.tick();
    assert.deepStrictEqual(listener.departed, [{ source: "p1" }]);
  });

  it("still counts a blow that nobody claims", () => {
    const { attacks } = hear({ ...BLOW, origin: null });
    assert.strictEqual(attacks[0]?.source, "");
  });

  it("ignores positions, which are pulled rather than delivered", () => {
    const origin = "p1";
    const entity = new Listener(new FakeRegion()).snapshot();
    for (const event of [
      { type: "entityAdded", origin, entity },
      { type: "entityUpdated", origin, changes: { x: 50, y: 50 } },
      { type: "entityOverridden", origin, key: "x", value: "50" },
    ] as const) {
      assert.deepStrictEqual(hear(event), NOTHING, event.type);
    }
  });

  it("ignores events meant for clients", () => {
    const here = { origin: "p1", x: 50, y: 50 } as const;
    for (const event of [
      { type: "sound", ...here, sound: "bleat" },
      { type: "particles", ...here, macro: "godmode", count: 3, on: null },
    ] as const) {
      assert.deepStrictEqual(hear(event), NOTHING, event.type);
    }
  });

  it("ignores its own events, even if the host delivers them", () => {
    const { region, listener } = listen();
    listener.receive({ ...BLOW, origin: listener.eid });
    listener.receive({ ...HELLO, origin: listener.eid });
    region.tick();
    assert.deepStrictEqual(listener.batch, NOTHING);
  });

  it("queues plain data, whoever it came from", () => {
    const { region, listener } = listen();
    const other = region.place(new Listener(region), 51, 50);
    other.emit({ type: "attack", x: 50, y: 50, weapon: null });
    other.emit({ type: "chat", x: 51, y: 50, text: "hi" });
    other.remove();
    region.tick();

    const { batch } = listener;
    assert.strictEqual(batch.attacks.length, 1);
    assert.strictEqual(batch.heard.length, 1);
    assert.strictEqual(batch.departed.length, 1);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(batch)), batch);
  });

  it("takes nothing in once removed", () => {
    const { listener } = listen();
    listener.remove();
    listener.receive(HELLO);
    assert.strictEqual(listener.pending, false);
  });
});
