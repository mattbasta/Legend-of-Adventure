import { Inventory } from "../../inventory.ts";
import { EntityType } from "../../types.ts";
import { checkItemCode, insideOf, Item } from "../item.ts";
import { Prop } from "../prop.ts";
import type { EntityDescription, Point } from "../types.ts";

const CHEST_INV_SIZE = 10;

/** How far apart dropped items can land, side to side, in tiles. */
const DROP_SPREAD = 0.1;

/**
 * Empties one item per blow, oldest first, and breaks on the blow that takes
 * the last one. Identical items share a slot but still come out one at a time.
 */
export class Chest extends Prop {
  /** Nobody is watching a chest's inventory, so there is no one to update. */
  private readonly contents = new Inventory(
    { updateInventory() {} },
    CHEST_INV_SIZE,
  );

  override get type(): EntityType {
    return EntityType.chest;
  }

  /**
   * Blows come from the middle of whoever strikes them, and chests are solid,
   * so from right beside one that is half a tile from its edge.
   */
  protected override get wiggleRoom(): Point {
    return { x: 0.5, y: 1.25 };
  }

  /** Returns whether it fit. Throws if there is no such item. */
  give(code: string): boolean {
    checkItemCode(code);
    const [given] = this.contents.give(code);
    return given;
  }

  protected override onStruck(): void {
    const code = this.contents.take();
    if (code !== null) {
      // Thrown a tile the way it faces, as the original did, and a chest always
      // faces down. That also keeps the item out of the chest's own footprint.
      // The jitter stops a chest's worth of items landing in one exact stack.
      const jitter = (this.rng.uniform() - 0.5) * DROP_SPREAD;
      const x = this.x + jitter;
      Item.drop(this.host, code, x, this.y + 1, insideOf(this));
    }
    if (this.contents.numItems() === 0) {
      this.shatter("chest_smash");
    }
  }

  override describe(): EntityDescription {
    return { proto: "chest" };
  }
}
