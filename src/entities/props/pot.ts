import type { EntityHost } from "../types.ts";
import { EntityType } from "../../types.ts";
import { Prop } from "../prop.ts";
import type { AttackEvent, EntityDescription, Point } from "../types.ts";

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

  hide(contents: { item?: string; ambush?: EntityType }): void {
    this.item = contents.item ?? null;
    this.ambush = contents.ambush ?? null;
  }

  protected override onStruck(_event: AttackEvent): void {
    if (this.item !== null) {
      // TODO: spawn an Item entity.
    } else if (this.ambush !== null) {
      this.host.spawn(this.ambush, this.x, this.y);
      // TODO: forward the blow, so whatever was hiding starts out angry.
    }
    this.shatter(this.variant > 1 ? "chest_smash" : "pot_smash");
  }

  override describe(): EntityDescription {
    return {
      image: "pots",
      clip: { x: 0, y: this.variant * 32, width: 32, height: 32 },
    };
  }
}
