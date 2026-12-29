import { z } from "zod";

import { type Body, middleOf } from "../geometry.ts";
import { EntityType } from "../types.ts";
import { WEAPONS, WEAPON_PREFIXES } from "./constants.ts";
import { Entity } from "./entity.ts";
import type {
  EntityDescription,
  EntityHost,
  EntityId,
  Point,
  RegionView,
} from "./types.ts";

export const ITEM_SIZE = 0.45;

/** How close something has to come to pick an item up, in tiles. */
export const ITEM_PICK_UP_DIST = 0.5;

/**
 * How long an item ignores whoever threw it. Thrown at a wall, it lands at
 * their feet, and they would have it back before they could step away.
 */
export const THROWER_PICK_UP_DELAY_MS = 2_000;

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
const weapon = z
  .string()
  .startsWith("w")
  .transform((code) => code.slice(1).split("."))
  .pipe(
    z.tuple([
      z.enum(Object.keys(WEAPONS)),
      z.enum(Object.keys(WEAPON_PREFIXES)),
      z.string().regex(/^\d+$/),
    ]),
  )
  .transform(([kind, prefix]) => ({
    column: GOODS_COLUMNS + WEAPON_PREFIXES[prefix]!,
    row: WEAPONS[kind]!,
  }));

/** `f<n>` for food and `p<n>` for potions, wrapped into the first columns. */
const goods = z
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

/** Parses an item code into its cell on the sprite sheet. */
const itemCode = z.union([weapon, goods]);
type SpriteCell = z.infer<typeof itemCode>;

/**
 * Throws unless `code` names a real item.
 *
 * A code decides what an item does as well as how it looks, so a bad one must
 * never become an item. Anything that stores codes for later should call this
 * on the way in, where the mistake was made, rather than find out on the way
 * out.
 */
export function checkItemCode(code: string): SpriteCell {
  const parsed = itemCode.safeParse(code);
  if (!parsed.success) {
    throw new Error(`invalid item code: ${JSON.stringify(code)}`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

/** Where an item is when it is in the middle of something, about to come out. */
export function insideOf(body: Body): Point {
  const middle = middleOf(body);
  return { x: middle.x - ITEM_SIZE / 2, y: middle.y + ITEM_SIZE / 2 };
}

export interface ItemDescription extends EntityDescription {
  /** Where it came from. Only said of an item that is landing right now. */
  readonly from?: Point;
}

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
  private readonly sprite: Readonly<SpriteCell>;
  /** Who cannot pick this up for now, though everyone else can. */
  private thrower: EntityId | null = null;
  /** Set only while we are being announced; see `drop`. */
  private from: Point | null = null;

  /**
   * Leaves an item on the ground. The one way items enter the world: position
   * has to be settled before `add`, which is what announces it to clients.
   *
   * Lands exactly where it is told to, walls or no walls; see `toss`.
   *
   * Clients draw it flying in from `from`, if that is given. Whoever hears of
   * it later, on entering the region, finds it already lying there.
   */
  static drop(
    host: EntityHost,
    code: string,
    x: number,
    y: number,
    from: Point | null = null,
  ): Item {
    const item = new Item(host, code);
    item.x = x;
    item.y = y;
    item.from = from;
    host.add(item);
    item.from = null;
    return item;
  }

  /**
   * Leaves an item `dx` and `dy` tiles from whoever had it, or as far that way
   * as the walls allow, since nobody could get at it inside one.
   */
  static toss(
    host: EntityHost,
    code: string,
    owner: Body,
    dx: number,
    dy: number,
  ): Item {
    const { x, y } = owner;
    const body = { x, y, width: ITEM_SIZE, height: ITEM_SIZE };
    const landed = host.hitmap.push(body, dx, dy);
    // It is seen to leave from their middle, rather than from a corner.
    return Item.drop(host, code, landed.x, landed.y, insideOf(owner));
  }

  /** Throws if `code` is not a real item; see `checkItemCode`. */
  constructor(host: EntityHost, code: string) {
    super(host);
    this.code = code;
    this.sprite = checkItemCode(code);
    this.width = ITEM_SIZE;
    this.height = ITEM_SIZE;

    this.schedule(() => this.remove(), ITEM_DESPAWN_MS);
  }

  override get type(): EntityType {
    return EntityType.item;
  }

  /** Keeps whoever just threw this from picking it straight back up. */
  thrownBy(eid: EntityId): void {
    this.thrower = eid;
    this.schedule(() => (this.thrower = null), THROWER_PICK_UP_DELAY_MS);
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
      if (ref.eid === this.thrower) {
        continue;
      }
      if (this.host.offerItem(ref.eid, this.code)) {
        this.remove();
        return;
      }
    }
  }

  override describe(): ItemDescription {
    return {
      ...(this.from && { from: this.from }),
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
