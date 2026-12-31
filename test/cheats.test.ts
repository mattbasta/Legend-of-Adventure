import { describe, it } from "node:test";
import * as assert from "assert";

import {
  type CheatTarget,
  handleCheat,
  type TeleportResult,
} from "../src/cheats.ts";
import type { EntityType } from "../src/types.ts";

/** Records what the commands ask for; knows nothing about real players. */
class FakeTarget implements CheatTarget {
  eid = "e1";
  x = 10;
  y = 20;
  health = 80;

  replies: Array<string> = [];
  calls: Array<[method: string, ...args: Array<unknown>]> = [];

  freeSlot: number | null = 3;
  teleportResult: TeleportResult = "ok";
  fits: (x: number, y: number) => boolean = () => true;

  region = {
    id: "overworld,field:0,0",
    terrain: {
      hitmap: { fits: (x: number, y: number) => this.fits(x, y) },
    },
    spawn: (type: EntityType, x: number, y: number) => {
      this.calls.push(["spawn", type, x, y]);
    },
  };

  reply(message: string) {
    this.replies.push(message);
  }
  setHealth(health: number) {
    this.calls.push(["setHealth", health]);
    this.health = Math.min(health, 100);
  }
  setInvulnerable(invulnerable: boolean) {
    this.calls.push(["setInvulnerable", invulnerable]);
  }
  giveItem(itemCode: string) {
    this.calls.push(["giveItem", itemCode]);
    return this.freeSlot;
  }
  teleport(x: number, y: number, regionID?: string) {
    this.calls.push(["teleport", x, y, regionID]);
    return this.teleportResult;
  }
  rename(name: string) {
    this.calls.push(["rename", name]);
  }
  overrideProperty(key: string, value: string) {
    this.calls.push(["overrideProperty", key, value]);
  }
  showEffect(effect: string) {
    this.calls.push(["showEffect", effect]);
  }
  clearEffect() {
    this.calls.push(["clearEffect"]);
  }
}

/** Runs one message, asserting it was consumed rather than left as chat. */
function run(message: string, setup: Partial<FakeTarget> = {}) {
  const target = Object.assign(new FakeTarget(), setup);
  assert.strictEqual(handleCheat(message, target), true);
  return target;
}

describe("slash commands", () => {
  it("leaves ordinary chat alone", () => {
    const target = new FakeTarget();
    assert.strictEqual(handleCheat("hello /hea 5", target), false);
    assert.strictEqual(handleCheat("", target), false);
    assert.deepStrictEqual(target.calls, []);
    assert.deepStrictEqual(target.replies, []);
  });

  it("/help lists every other command", () => {
    assert.deepStrictEqual(run("/help").replies, [
      "Commands: /get #health|#eid, /hea HEALTH, /giv ITEM_CODE, " +
        "/loc, /tel X Y [REGION_ID], /nam NAME, /epu KEY VALUE, /god on|off, " +
        "/efx EFFECT, /efc, /spn TYPE",
    ]);
  });

  it("/get reports health or the eid", () => {
    assert.deepStrictEqual(run("/get #health").replies, ["80"]);
    const target = run("/get #eid");
    assert.deepStrictEqual(target.replies, [target.eid]);
  });

  it("/hea sets health and reports the result", () => {
    const target = run("/hea 250");
    assert.deepStrictEqual(target.calls, [["setHealth", 250]]);
    assert.deepStrictEqual(target.replies, ["Updating health to 100"]);
    assert.deepStrictEqual(run("/hea -5").calls, [["setHealth", -5]]);
  });

  it("/giv gives an item and reports its slot", () => {
    const target = run("/giv wsw.sharp.12");
    assert.deepStrictEqual(target.calls, [["giveItem", "wsw.sharp.12"]]);
    assert.deepStrictEqual(target.replies, ["Item is in slot 3"]);
  });

  it("/giv accepts every kind of item", () => {
    for (const code of ["f5", "p2", "wsw.sharp.12"]) {
      assert.deepStrictEqual(run(`/giv ${code}`).calls, [["giveItem", code]]);
    }
  });

  it("/giv reports a full inventory", () => {
    assert.deepStrictEqual(run("/giv f5", { freeSlot: null }).replies, [
      "Item could not be given",
    ]);
  });

  it("/loc names the region, and does nothing else", () => {
    for (const message of ["/loc", "/loc f5"]) {
      const target = run(message);
      assert.deepStrictEqual(target.replies, [target.region.id]);
      assert.deepStrictEqual(target.calls, []);
    }
  });

  it("/tel teleports within the region or to another", () => {
    const here = run("/tel 5 6");
    assert.deepStrictEqual(here.calls, [["teleport", 5, 6, undefined]]);
    assert.deepStrictEqual(here.replies, []);

    const region = "overworld,field:-1:0,shop:3:4";
    assert.deepStrictEqual(run(`/tel 5 6 ${region}`).calls, [
      ["teleport", 5, 6, region],
    ]);
  });

  it("/tel explains why it did not move", () => {
    assert.deepStrictEqual(
      run("/tel 5 6", { teleportResult: "unknown-region" }).replies,
      ["No such region"],
    );
    assert.deepStrictEqual(
      run("/tel 5 6", { teleportResult: "out-of-bounds" }).replies,
      ["Those coordinates are outside the region"],
    );
  });

  it("/nam renames, spaces included", () => {
    assert.deepStrictEqual(run("/nam Sir Robin 2").calls, [
      ["rename", "Sir Robin 2"],
    ]);
  });

  it("/epu overrides a property", () => {
    assert.deepStrictEqual(run("/epu image wolf").calls, [
      ["overrideProperty", "image", "wolf"],
    ]);
  });

  it("/god toggles invulnerability", () => {
    assert.deepStrictEqual(run("/god on").calls, [["setInvulnerable", true]]);
    assert.deepStrictEqual(run("/god off").calls, [["setInvulnerable", false]]);
  });

  it("/efx shows an effect and /efc clears it", () => {
    assert.deepStrictEqual(run("/efx flip").calls, [["showEffect", "flip"]]);
    assert.deepStrictEqual(run("/efc").calls, [["clearEffect"]]);
    // The only spelling the Go version accepted.
    assert.deepStrictEqual(run("/efc x").calls, [["clearEffect"]]);
  });

  it("/spn spawns beside the player", () => {
    const target = run("/spn sheep");
    assert.deepStrictEqual(target.calls, [["spawn", "sheep", 11.5, 20]]);
    assert.deepStrictEqual(target.replies, ["Spawned sheep"]);
  });

  it("/spn avoids walls, and gives up when there is no room", () => {
    const wallToTheRight = (x: number) => x < 10;
    assert.deepStrictEqual(
      run("/spn death_waker", { fits: wallToTheRight }).calls,
      [["spawn", "death_waker", 8.5, 20]],
    );

    const boxedIn = run("/spn sheep", { fits: () => false });
    assert.deepStrictEqual(boxedIn.calls, []);
    assert.deepStrictEqual(boxedIn.replies, ["No room to spawn sheep here"]);
  });

  it("/spn lists the types it knows when given another", () => {
    for (const type of ["dragon", "player", "Sheep", ""]) {
      const { calls, replies } = run(`/spn ${type}`);
      assert.deepStrictEqual(calls, []);
      assert.strictEqual(replies.length, 1);
      assert.match(
        replies[0]!,
        /^Unknown entity type\. Try one of: .*\bsheep\b/,
      );
      assert.match(replies[0]!, /Usage: \/spn TYPE$/);
      assert.doesNotMatch(replies[0]!, /player/);
    }
  });

  const badArguments: Array<[message: string, reply: string]> = [
    ["/get", "Unknown property. Usage: /get #health|#eid"],
    ["/get #mana", "Unknown property. Usage: /get #health|#eid"],
    ["/hea", "Invalid health. Usage: /hea HEALTH"],
    ["/hea 12abc", "Invalid health. Usage: /hea HEALTH"],
    ["/giv", "Invalid item code. Usage: /giv ITEM_CODE"],
    ["/giv x1", "Invalid item code. Usage: /giv ITEM_CODE"],
    ["/giv f5x", "Invalid item code. Usage: /giv ITEM_CODE"],
    ["/giv wsw.plain", "Invalid item code. Usage: /giv ITEM_CODE"],
    ["/giv wsw.shiny.3", "Invalid item code. Usage: /giv ITEM_CODE"],
    ["/giv f5:9", "Invalid item code. Usage: /giv ITEM_CODE"],
    [
      "/tel",
      "Expected coordinates and an optional region. Usage: /tel X Y [REGION_ID]",
    ],
    [
      "/tel 5",
      "Expected coordinates and an optional region. Usage: /tel X Y [REGION_ID]",
    ],
    ["/tel -5 6", "Invalid coordinates. Usage: /tel X Y [REGION_ID]"],
    ["/tel 5 6 narnia", "Invalid region. Usage: /tel X Y [REGION_ID]"],
    ["/nam", "Invalid name. Usage: /nam NAME"],
    ["/nam <b>", "Invalid name. Usage: /nam NAME"],
    ["/nam a\nb", "Invalid name. Usage: /nam NAME"],
    ["/epu", "Expected a key and a value. Usage: /epu KEY VALUE"],
    ["/epu image", "Expected a key and a value. Usage: /epu KEY VALUE"],
    ['/epu image "', "Invalid entity value. Usage: /epu KEY VALUE"],
    ["/epu __proto__ x", "Invalid entity key. Usage: /epu KEY VALUE"],
    ["/god", "Expected on or off. Usage: /god on|off"],
    ["/god maybe", "Expected on or off. Usage: /god on|off"],
    ["/efx", "Expected an effect. Usage: /efx EFFECT"],
  ];
  for (const [message, reply] of badArguments) {
    it(`answers ${JSON.stringify(message)} with a usage line`, () => {
      const target = run(message);
      assert.deepStrictEqual(target.calls, []);
      assert.deepStrictEqual(target.replies, [reply]);
      // Chat is rendered as sanitized HTML; a tag would silently disappear.
      assert.doesNotMatch(reply, /</);
    });
  }

  it("consumes unknown commands", () => {
    // `/pan` was the Go version's deliberate crash, and is gone.
    for (const message of [
      "/",
      "/bogus",
      "/pan sure",
      "/constructor",
      "/HEA 1",
    ]) {
      const target = run(message);
      assert.deepStrictEqual(target.calls, []);
      assert.deepStrictEqual(target.replies, ["Unknown command"]);
    }
  });

  it("never throws, even when the player does", () => {
    const target = run("/nam Bob", {
      rename() {
        throw new Error("boom");
      },
    });
    assert.deepStrictEqual(target.replies, ["Command failed"]);
  });
});
