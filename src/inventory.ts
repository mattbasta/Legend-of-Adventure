import { Item } from "./entities/item.ts";
import type { EntityHost, EntityId } from "./entities/types.ts";
import type { RegionEvent, Unsigned } from "./events.ts";
import { type Body, middleOf } from "./geometry.ts";
import { logger } from "./logger.ts";
import type {
  ClientMessage,
  OfType,
  RegionMessage,
} from "./shared/messages.ts";

const FOOD_HEALTH_INCREASE = 75;
const INV_MAX_STACK = 32;

/** All an inventory asks of its owner is to be told when it changes. */
export interface InventoryOwner {
  updateInventory(): void;
}

/** Particles relative to where we stand. */
export type OwnParticles = Omit<
  OfType<RegionMessage, "particles">,
  "type" | "origin" | "on"
>;

/** What it takes to do something with an item, rather than just hold it. */
export interface ItemUser extends Body {
  readonly eid: EntityId;
  readonly host: EntityHost;
  readonly movement: { readonly dirX: number; readonly dirY: number };

  /** Tells everybody else in the region. */
  emit(event: Unsigned<RegionEvent>): void;
  /** Returns whether there was anything to heal. */
  heal(amount: number): boolean;
  /** Puts us under an effect until it wears off or another replaces it. */
  setEffect(effect: string, ms: number): void;
  showParticles(particles: OwnParticles): void;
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

  cycle(to: OfType<ClientMessage, "cycle">["to"]) {
    this.consolidate();
    const count = this.numItems();
    if (count < 2) {
      return;
    }

    if (to === "back") {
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

  use(i: number, holder: ItemUser) {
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
        if (!holder.heal(FOOD_HEALTH_INCREASE)) {
          return;
        }
        this.remove(i);
        holder.showParticles({ macro: "eatfood", count: 10, x: 0.5, y: -0.5 });
        break;

      case "w": {
        const from = middleOf(holder);
        holder.emit({ type: "attack", ...from, weapon: contents });
        break;
      }

      case "p":
        this.remove(i);

        const effectN = (Math.random() * 4) | 0;
        // One to two seconds, in whole ticks.
        const effectDuration = (((Math.random() * 10) | 0) + 10) * 100;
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
        // From nobody, so that the drinker hears it too.
        holder.host.broadcast({
          type: "sound",
          origin: null,
          sound: `potion${(Math.random() * 2) | 0}`,
          x,
          y,
        });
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

  /** Takes everything, one entry per item however they were stacked. */
  takeAll(): string[] {
    const items = this.slots.flatMap((code, i) =>
      code === null ? [] : Array<string>(this.counts[i]!).fill(code),
    );
    this.clear();
    this.owner.updateInventory();
    return items;
  }

  /**
   * Throws the front item a tile in the direction the dropper is facing, or up
   * to the wall if there is one in between.
   */
  drop(dropper: ItemUser) {
    const item = this.take();
    if (item === null) {
      return;
    }

    logger.debug({ dropper: dropper.eid, item }, "dropping item");
    const { dirX, dirY } = dropper.movement;
    Item.toss(dropper.host, item, dropper, dirX, dirY).thrownBy(dropper.eid);
  }
}
