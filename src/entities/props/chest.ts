import { EntityType } from "../../types.ts";
import { Prop } from "../prop.ts";
import type { EntityDescription, Point } from "../types.ts";

/** Empties one item per blow, then breaks. */
export class Chest extends Prop {
  override get type(): EntityType {
    return EntityType.chest;
  }

  protected override get wiggleRoom(): Point {
    return { x: 0.35, y: 1.25 };
  }

  // TODO: reconcile with src/inventory.ts, which is still typed against the
  // old structural Entity.
  private readonly contents: string[] = [];

  give(code: string): void {
    this.contents.push(code);
  }

  protected override onStruck(): void {
    const code = this.contents.pop();
    if (code !== undefined) {
      // TODO: spawn an Item entity at our feet.
    }
    if (this.contents.length === 0) {
      this.shatter("chest_smash");
    }
  }

  override describe(): EntityDescription {
    return { proto: "avatar", image: "chest" };
  }
}
