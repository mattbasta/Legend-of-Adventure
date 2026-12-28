import { KillableEntity } from "./entities/BaseEntity.ts";
import { Item } from "./entities/item.ts";
import { Event, EventType } from "./events.ts";
import type { Entity } from "./types.ts";
import { logger } from "./logger.ts";

const FOOD_HEALTH_INCREASE = 75;
const INV_MAX_STACK = 32;

/** All an inventory asks of its owner is to be told when it changes. */
export interface InventoryOwner {
  updateInventory(): void;
}

export class Inventory {
  owner: InventoryOwner;
  capacity: number;

  slots: Array<null | string>;
  counts: Array<number>;

  constructor(owner: InventoryOwner, capacity: number) {
    this.owner = owner;
    this.capacity = capacity;

    this.slots = new Array(capacity);
    this.counts = new Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.slots[i] = null;
      this.counts[i] = 0;
    }
  }

  numItems() {
    return this.slots.reduce((acc, cur) => acc + (cur ? 1 : 0), 0);
  }

  isFull() {
    return this.slots.every((x) => x);
  }

  give(item: string): [given: true, slot: number] | [given: false, slot: null] {
    for (let i = 0; i < this.capacity; i++) {
      if (this.slots[i] === item && this.counts[i]! < INV_MAX_STACK) {
        this.counts[i]! += 1;
        this.owner.updateInventory();
        return [true, i];
      }
    }

    if (this.isFull()) {
      return [false, null];
    }

    for (let i = 0; i < this.capacity; i++) {
      if (this.slots[i]) {
        continue;
      }
      this.slots[i] = item;
      this.counts[i] = 1;
      this.owner.updateInventory();
      return [true, i];
    }

    return [false, null];
  }

  clear() {
    for (let i = 0; i < this.capacity; i++) {
      this.clearSlot(i);
    }
  }

  clearSlot(i: number) {
    this.slots[i] = null;
    this.counts[i] = 0;
  }

  consolidate() {
    for (let i = 0; i < this.capacity - 1; i++) {
      if (this.slots[i]) {
        continue;
      }

      for (let j = i + 1; j < this.capacity; j++) {
        if (!this.slots[j]) {
          continue;
        }

        this.slots[i] = this.slots[j]!;
        this.counts[i] = this.counts[j]!;
        this.clearSlot(j);
        break;
      }
      if (!this.slots[i]) {
        break;
      }
    }
  }

  /** "f" cycles the selection forward, "b" backward. */
  cycle(command: "f" | "b") {
    this.consolidate();
    const count = this.numItems();
    if (count < 2) {
      return;
    }

    if (command === "b") {
      const firstItem = this.slots[0]!;
      const firstCount = this.counts[0]!;
      for (let i = 0; i < count - 1; i++) {
        this.slots[i] = this.slots[i + 1]!;
        this.counts[i] = this.counts[i + 1]!;
      }
      this.slots[count - 1] = firstItem;
      this.counts[count - 1] = firstCount;
    } else {
      const lastItem = this.slots[count - 1]!;
      const lastCount = this.counts[count - 1]!;
      for (let i = count - 1; i > 0; i--) {
        this.slots[i] = this.slots[i - 1]!;
        this.counts[i] = this.counts[i - 1]!;
      }
      this.slots[0] = lastItem;
      this.counts[0] = lastCount;
    }
    this.owner.updateInventory();
  }

  use(i: number, holder: Entity) {
    if (i < 0 || i >= this.capacity) {
      return;
    }
    const contents = this.slots[i];
    if (contents == null) {
      return;
    }

    logger.debug({ holder: holder.eid, item: this.slots[i] }, "using item");

    const x = holder.x;
    const y = holder.y;

    switch (contents[0]) {
      case "f":
        if (!(holder instanceof KillableEntity)) {
          return;
        }
        logger.debug(
          {
            holder: holder.eid,
            health: holder.health,
            maxHealth: holder.maxHealth,
          },
          "consumed food",
        );
        if (holder.isAtMaxHealth()) {
          return;
        }
        holder.incrementHealth(FOOD_HEALTH_INCREASE);
        this.remove(i);

        holder.onEvent(
          new Event(EventType.PARTICLE_MACRO, "0.5 -0.5 eatfood 10 local"),
        );
        holder.region.broadcast(
          new Event(
            EventType.PARTICLE_MACRO,
            `0.5 -0.5 eatfood 10 ${holder.eid}`,
            holder,
          ),
        );
        break;

      case "w": {
        // An entity's position is its bottom left corner. Swinging from there
        // reached a tile further down and left than it did up and right.
        const middleX = x + holder.width / 2;
        const middleY = y - holder.height / 2;
        holder.region.broadcast(
          new Event(
            EventType.DIRECT_ATTACK,
            `${middleX} ${middleY} ${contents}`,
            holder,
          ),
        );
        break;
      }

      case "p":
        this.remove(i);

        const effectN = (Math.random() * 4) | 0;
        const effectDuration = ((Math.random() * 10) | 0) + 10;
        switch (effectN) {
          case 0:
            holder.setEffect("flip", effectDuration);
            break;
          case 1:
            holder.setEffect("invincible", effectDuration);
            break;
          case 2:
            holder.setEffect("blindness", effectDuration);
            break;
          case 3:
            holder.setEffect("drained", effectDuration);
            break;
        }
        holder.region.broadcast(
          new Event(
            EventType.SOUND,
            `potion${(Math.random() * 2) | 0}:${x}:${y}`,
            null,
          ),
        );
        break;
    }
  }

  remove(i: number) {
    this.counts[i]! -= 1;
    if (!this.counts[i]) {
      this.slots[i] = null;
    }
    this.consolidate();
    this.owner.updateInventory();
  }

  /** Takes one item from the front slot, or returns null if there are none. */
  take(): string | null {
    const item = this.slots[0] ?? null;
    if (item !== null) {
      this.remove(0);
    }
    return item;
  }

  /** Throws the front item a tile in the direction the dropper is facing. */
  drop(dropper: Entity) {
    const item = this.take();
    if (item === null) {
      return;
    }

    logger.debug({ dropper: dropper.eid, item }, "dropping item");
    Item.drop(
      dropper.region,
      item,
      dropper.x + dropper.dirX,
      dropper.y + dropper.dirY,
    );
  }
}
