import { Event, EventType } from "../../events.ts";
import { isOn } from "../../geometry.ts";
import { EntityType } from "../../types.ts";
import { checkItemCode, insideOf, Item } from "../item.ts";
import { Prop } from "../prop.ts";
import type {
  AttackEvent,
  EntityDescription,
  EntityHost,
  Point,
} from "../types.ts";

/** How far shop pots stand below the tile they belong to; see `placePotShop`. */
const BELOW_TILE = 0.25;

/** Breaks on the first blow, spilling whatever it was hiding. */
export class Pot extends Prop {
  private readonly variant: number;
  private item: string | null = null;
  private ambush: EntityType | null = null;

  constructor(host: EntityHost, variant: number) {
    super(host);
    this.variant = variant;
  }

  override get type(): EntityType {
    return EntityType.pot;
  }

  protected override get wiggleRoom(): Point {
    return { x: 0.5, y: 0.5 };
  }

  /**
   * Measured from the pot's tile and not its body, so that it can be hit from
   * any of the tiles around it. Shops stack pots in columns, and half a tile is
   * as far as this can reach before one blow breaks three of them.
   */
  override hitsMe(event: AttackEvent): boolean {
    const { x, y, width, height } = this;
    const tile = { x, y: y - BELOW_TILE, width, height };
    return isOn(tile, event, this.wiggleRoom);
  }

  /** Throws if there is no such item. */
  hide(contents: { item?: string; ambush?: EntityType }): void {
    if (contents.item !== undefined) {
      checkItemCode(contents.item);
    }
    this.item = contents.item ?? null;
    this.ambush = contents.ambush ?? null;
  }

  protected override onStruck(event: AttackEvent): void {
    if (this.item !== null) {
      const inside = insideOf(this);
      Item.drop(this.host, this.item, inside.x, this.y, inside);
    } else if (this.ambush !== null) {
      this.spring(this.ambush, event);
    }
    this.shatter(this.variant > 1 ? "chest_smash" : "pot_smash");
  }

  /**
   * Lets out whatever was hiding, and passes the blow on so it starts angry.
   *
   * Every attack is delivered to everyone and each entity answers `hitsMe` for
   * itself. The newcomer is owed the same, and missed out only because it did
   * not exist when this one was broadcast — so it is handed the original event
   * and left to judge it like anyone else. It stands on the pot's tile with a
   * hitbox at least as generous, so a blow that broke the pot reaches it too.
   *
   * Broadcasting again would strike every bystander twice, and telling the
   * newcomer directly that it was hurt would be a second way to deal damage.
   */
  private spring(type: EntityType, { source, x, y, blow }: AttackEvent): void {
    const eid = this.host.spawn(type, this.x, this.y - BELOW_TILE);
    if (eid === null) {
      return;
    }
    this.host.deliver(
      eid,
      new Event(EventType.DIRECT_ATTACK, `${x} ${y} ${blow.weapon ?? "null"}`, {
        eid: source,
      }),
    );
  }

  override describe(): EntityDescription {
    return {
      image: "pots",
      clip: { x: 0, y: this.variant * 32, width: 32, height: 32 },
    };
  }
}
