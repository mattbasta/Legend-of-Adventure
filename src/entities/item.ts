import { z } from "zod";

import { EntityType } from "../types.ts";
import { WEAPONS, WEAPON_PREFIXES } from "./constants.ts";
import { Entity } from "./entity.ts";
import type { EntityDescription, EntityHost, RegionView } from "./types.ts";

export const ITEM_SIZE = 0.45;

/** How close something has to come to pick an item up, in tiles. */
export const ITEM_PICK_UP_DIST = 0.5;

/**
 * How long an item lies around before it is swept up.
 *
 * New behavior: nothing before this ever swept up a lone item. In the Python
 * original, items went when their whole location was reaped, ten minutes after
 * its last player left (`entity_despawn_time`), and in the Go port when their
 * region was. A region somebody lives in is never reaped, so there they piled
 * up for good. The ten minutes is Python's.
 */
export const ITEM_DESPAWN_MS = 10 * 60 * 1000;

/** The sprite sheet is a grid; goods fill the first columns, weapons the rest. */
const SPRITE_PX = 24;
const GOODS_COLUMNS = 5;
const POTION_ROW = 5;

/** `w<kind>.<prefix>.<level>`: a column per prefix, a row per kind. */
const weaponSprite = z
  .string()
  .startsWith("w")
  .transform((code) => code.slice(1).split("."))
  .pipe(
    z
      .tuple([
        z.enum(Object.keys(WEAPONS)),
        z.enum(Object.keys(WEAPON_PREFIXES)),
      ])
      .rest(z.string()),
  )
  .transform(([kind, prefix]) => ({
    column: GOODS_COLUMNS + WEAPON_PREFIXES[prefix]!,
    row: WEAPONS[kind]!,
  }));

/** `f<n>` for food and `p<n>` for potions, wrapped into the first columns. */
const goodsSprite = z
  .string()
  .regex(/^[fp]\d+$/)
  .transform((code) => {
    const index = Number(code.slice(1));
    return {
      column: index % GOODS_COLUMNS,
      row:
        Math.floor(index / GOODS_COLUMNS) + (code[0] === "p" ? POTION_ROW : 0),
    };
  });

const itemSprite = z.union([weaponSprite, goodsSprite]);

/**
 * Something lying on the ground, waiting to be picked up.
 *
 * Perception is pulled: rather than listening for everyone's movements, it
 * looks around its own feet each tick and offers itself to whoever is there.
 * One consequence is that standing still on an item with full pockets and then
 * making room picks it up at once, where the old item waited for you to move.
 */
export class Item extends Entity {
  readonly code: string;
  private readonly sprite: { readonly column: number; readonly row: number };

  /**
   * Leaves an item on the ground. The one way items enter the world: position
   * has to be settled before `add`, which is what announces it to clients.
   */
  static drop(host: EntityHost, code: string, x: number, y: number): Item {
    const item = new Item(host, code);
    item.x = x;
    item.y = y;
    host.add(item);
    return item;
  }

  constructor(host: EntityHost, code: string) {
    super(host);
    this.code = code;
    this.width = ITEM_SIZE;
    this.height = ITEM_SIZE;

    const parsed = itemSprite.safeParse(code);
    if (!parsed.success) {
      // Drawn wrong is better than thrown: most items are made while something
      // is halfway through dying, and must not leave it stuck there.
      this.log.warn({ code }, "no sprite for item code");
    }
    this.sprite = parsed.data ?? { column: 0, row: 0 };

    this.schedule(() => this.remove(), ITEM_DESPAWN_MS);
  }

  override get type(): EntityType {
    return EntityType.item;
  }

  override tick(now: number, view: RegionView): void {
    super.tick(now, view);
    if (this.gone) {
      return;
    }
    // Nearest first, so a race goes to whoever is closest. We offer to
    // everything in reach and let the host say who can carry: what has
    // pockets is not something a Sighting knows.
    for (const ref of this.look(view, ITEM_PICK_UP_DIST)) {
      if (this.host.offerItem(ref.eid, this.code)) {
        this.remove();
        return;
      }
    }
  }

  override describe(): EntityDescription {
    return {
      proto: "item",
      code: this.code,
      clip: {
        x: this.sprite.column * SPRITE_PX,
        y: this.sprite.row * SPRITE_PX,
        width: this.width * 50,
        height: this.height * 50,
      },
    };
  }
}
