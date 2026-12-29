import { Event, EventType } from "../../events.ts";
import { middleOf } from "../../geometry.ts";
import { EntityType } from "../../types.ts";
import { checkItemCode, Item, ITEM_SIZE } from "../item.ts";
import { Prop } from "../prop.ts";
import type {
  AttackEvent,
  EntityDescription,
  EntityHost,
  Point,
} from "../types.ts";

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
    return { x: 0.3, y: 0.4 };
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
      const centered = middleOf(this).x - ITEM_SIZE / 2;
      Item.drop(this.host, this.item, centered, this.y);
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
   * and left to judge it like anyone else. It stands exactly where the pot
   * stood with a hitbox at least as generous, so a blow that broke the pot
   * reaches it too.
   *
   * Broadcasting again would strike every bystander twice, and telling the
   * newcomer directly that it was hurt would be a second way to deal damage.
   */
  private spring(type: EntityType, { source, x, y, blow }: AttackEvent): void {
    const eid = this.host.spawn(type, this.x, this.y);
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
