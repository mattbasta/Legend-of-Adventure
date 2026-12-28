import { describe, it, mock } from "node:test";
import * as assert from "assert";

import { Entity } from "../src/entities/entity.ts";
import type {
  AttackEvent,
  DepartedEvent,
  EntityDescription,
  EventBatch,
  HeardEvent,
} from "../src/entities/types.ts";
import { Event, type EventBodies, EventType } from "../src/events.ts";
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
function hear<T extends EventType>(
  type: T,
  body: EventBodies[T],
  origin: { eid: string } | null = { eid: "p1" },
): EventBatch {
  const { region, listener } = listen();
  region.broadcast(new Event(type, body, origin));
  region.tick();
  return listener.batch;
}

/** A body the compiler would reject, as a version-skewed peer might send. */
const malformed = (body: string) => body as `${number} ${number} ${string}`;

describe("Entity.receive", () => {
  it("queues a direct attack, with where it landed and what struck", () => {
    assert.deepStrictEqual(
      hear(EventType.DIRECT_ATTACK, "50.5 49.25 wsw.sharp.12"),
      {
        ...NOTHING,
        attacks: [
          {
            source: "p1",
            x: 50.5,
            y: 49.25,
            blow: { damage: 10, weapon: "wsw.sharp.12" },
          },
        ],
      },
    );
  });

  it("reads a `null` weapon as bare hands", () => {
    const { attacks } = hear(EventType.DIRECT_ATTACK, "50 50 null");
    assert.strictEqual(attacks[0]?.blow.weapon, null);
  });

  it("queues attacks that miss, leaving the hitbox to the receiver", () => {
    const { attacks } = hear(EventType.DIRECT_ATTACK, "90 90 null");
    assert.strictEqual(attacks.length, 1);
  });

  it("queues chat as heard speech, newlines and all", () => {
    assert.deepStrictEqual(hear(EventType.CHAT, "48 50\nhello\nthere"), {
      ...NOTHING,
      heard: [{ source: "p1", x: 48, y: 50, message: "hello\nthere" }],
    });
  });

  it("queues a death as a departure of its origin", () => {
    assert.deepStrictEqual(hear(EventType.DEATH, ""), {
      ...NOTHING,
      departed: [{ source: "p1" }],
    });
  });

  it("ignores a death that names nobody", () => {
    assert.deepStrictEqual(hear(EventType.DEATH, "", null), NOTHING);
  });

  it("queues an exit as a departure of whoever its body names", () => {
    assert.deepStrictEqual(hear(EventType.REGION_EXIT, "p2", null), {
      ...NOTHING,
      departed: [{ source: "p2" }],
    });
  });

  it("reports one departure when something dies and is then removed", () => {
    const { region, listener } = listen();
    region.broadcast(new Event(EventType.DEATH, "", { eid: "p1" }));
    region.broadcast(new Event(EventType.REGION_EXIT, "p1", { eid: "p1" }));
    region.tick();
    assert.deepStrictEqual(listener.departed, [{ source: "p1" }]);
  });

  it("still counts a blow that nobody claims", () => {
    const { attacks } = hear(EventType.DIRECT_ATTACK, "50 50 null", null);
    assert.strictEqual(attacks[0]?.source, "");
  });

  it("ignores positions, which are pulled rather than delivered", () => {
    for (const type of [
      EventType.ENTITY_UPDATE,
      EventType.REGION_ENTRANCE,
      EventType.SPAWN,
    ]) {
      assert.deepStrictEqual(hear(type, "{}\n50 50"), NOTHING, type);
    }
  });

  it("ignores events meant for clients", () => {
    assert.deepStrictEqual(hear(EventType.SOUND, "bleat:50:50"), NOTHING);
    assert.deepStrictEqual(hear(EventType.PARTICLE_MACRO, "1 2 x 3"), NOTHING);
  });

  it("ignores its own events, even if the host delivers them", () => {
    const { region, listener } = listen();
    listener.receive(
      new Event(EventType.DIRECT_ATTACK, "50 50 null", listener),
    );
    listener.receive(new Event(EventType.CHAT, "50 50\nhi", listener));
    region.tick();
    assert.deepStrictEqual(listener.batch, NOTHING);
  });

  it("logs and drops a malformed event without losing the good ones", () => {
    const { region, listener } = listen();
    const debug = mock.method(listener.log, "debug", () => {});

    region.broadcast(
      new Event(EventType.DIRECT_ATTACK, malformed("over there"), {
        eid: "p1",
      }),
    );
    assert.strictEqual(debug.mock.callCount(), 1);

    region.broadcast(
      new Event(EventType.DIRECT_ATTACK, "50 50 null", { eid: "p1" }),
    );
    region.tick();
    assert.strictEqual(listener.attacks.length, 1);
    assert.strictEqual(debug.mock.callCount(), 1);
  });

  it("queues plain data, even when the origin is a live entity", () => {
    const { region, listener } = listen();
    const other = region.place(new Listener(region), 51, 50);
    other.emit(EventType.DIRECT_ATTACK, "50 50 null");
    other.emit(EventType.CHAT, "51 50\nhi");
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
    listener.receive(new Event(EventType.CHAT, "50 50\nhi", { eid: "p1" }));
    assert.strictEqual(listener.pending, false);
  });
});
