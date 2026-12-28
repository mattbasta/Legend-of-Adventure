import { BaseEntity } from "./entities/BaseEntity.ts";
import type { Region } from "./regions.ts";
import type { EntityType } from "./types.ts";

export class VirtualEntity extends BaseEntity {
  constructor(type: EntityType, region: Region) {
    super(type, region);
  }

  onEvent() {}

  override getMetadata = () => {
    let image = this.type as string;
    if (this.type === "soldier") {
      image = `soldier${Math.ceil(Math.random() * 3)}`;
    }
    if (this.type === "child") {
      image = `child${Math.ceil(Math.random() * 2)}`;
    }
    if (this.type === "homely") {
      image = `homely${Math.ceil(Math.random() * 3)}`;
    }
    if (this.type === "item") {
      image = "items";
    }
    return { image };
  };
}
