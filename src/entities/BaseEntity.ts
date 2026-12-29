import type { Event } from "../events.ts";
import type { Region } from "../regions.ts";
import type { Entity, EntityType } from "../types.ts";
import { allocateEid } from "./entity.ts";

export abstract class BaseEntity implements Entity {
  type: EntityType;
  eid: string;
  region: Region;

  x: number;
  y: number;
  velX: number;
  velY: number;
  dirX: number;
  dirY: number;

  height: number = 1;
  width: number = 1;

  constructor(type: EntityType, region: Region, x: number = 0, y: number = 0) {
    this.type = type;
    this.eid = allocateEid();
    this.region = region;

    this.x = x;
    this.y = y;
    this.velX = 0;
    this.velY = 0;
    this.dirX = 0;
    this.dirY = 1;
  }
  setLocation(region: Region) {
    this.region = region;
  }
  setPosition(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  abstract onEvent(event: Event): void;

  tick() {}

  getMetadata = () => {
    return {};
  };
  toString() {
    return JSON.stringify(
      Object.assign(
        {
          eid: this.eid,
          type: this.type,
          x: this.x,
          y: this.y,
          velocity: [this.velX, this.velY],
          direction: [this.dirX, this.dirY],
          height: this.height,
          width: this.width,
        },
        this.getMetadata(),
      ),
    );
  }
}
