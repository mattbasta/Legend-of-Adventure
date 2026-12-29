import type { Logger } from "pino";
import type * as websocket from "ws";

import {
  type CheatTarget,
  handleCheat,
  type TeleportResult,
} from "./cheats.ts";
import { KillableEntity } from "./entities/BaseEntity.ts";
import { ATTACK_WIGGLE_ROOM } from "./entities/constants.ts";
import { damageOf } from "./entities/entity.ts";
import { sendEntityToLocation } from "./entities/moveEntity.ts";
import { parseEvent } from "./eventParsing.ts";
import { Event, EventType } from "./events.ts";
import { isOn } from "./geometry.ts";
import { Inventory } from "./inventory.ts";
import { logger } from "./logger.ts";
import { parseClientCommand } from "./protocol.ts";
import { getRegion, getRegionData } from "./regions.ts";
import { RegionType, WorldType } from "./terrainGen/constants.ts";
import { EntityType } from "./types.ts";
import { entityUpdateBody } from "./wire.ts";

export const MAX_HEALTH = 100;
/** One heart on the client; any less barely shows. */
const REVIVED_HEALTH = 10;
export const PLAYER_INVENTORY_SIZE = 5;
/** In tiles per millisecond, the same as the client moves itself. */
export const PLAYER_SPEED = 0.0075;

export class Player extends KillableEntity implements CheatTarget {
  ws: websocket.WebSocket;
  log: Logger;

  name: string = "Player";
  lastUpdate: number;

  effectTTL: number = 0;
  movementEffect: string | null = null;

  override godMode: boolean = false;

  health = MAX_HEALTH;
  maxHealth = MAX_HEALTH;

  inventory: Inventory;

  constructor(connection: websocket.WebSocket) {
    // The spawn region is always a valid ID, so getRegion cannot return null.
    super(
      EntityType.player,
      getRegion(WorldType.Overworld, RegionType.Field, 0, 0)!,
    );

    // The client starts itself in the middle of the first level and reports
    // nothing until it moves, so start from the same place.
    this.x = this.region.terrain.width / 2;
    this.y = this.region.terrain.height / 2;

    this.lastUpdate = Date.now();
    this.ws = connection;
    this.log = logger.child({ eid: this.eid });

    connection.on("message", this.onMessage);
    connection.on("close", this.onClose);

    this.send("haldo");

    this.inventory = new Inventory(this, PLAYER_INVENTORY_SIZE);
    this.inventory.give("wsw.sharp.12");
    this.inventory.give("f5");
    this.inventory.give("f5");

    this.region.addEntity(this);
    this.send(`lev${this.region}`);
  }

  onMessage = (message: Buffer, isBinary: boolean) => {
    if (isBinary) {
      return;
    }

    const parsed = parseClientCommand(message.toString("utf-8"));
    if (!parsed) {
      return;
    }
    if (!parsed.ok) {
      // Well-formed bodies are the client's job; anything else is either a
      // bug or a cheat attempt.
      this.log.warn(
        { cmd: parsed.cmd, issues: parsed.error.issues },
        "rejected malformed client command",
      );
      return;
    }

    const command = parsed.command;
    switch (command.cmd) {
      case "cyc": // cycle inventory
        this.inventory.cycle(command.body);
        return;

      case "cha": // chat
        if (handleCheat(command.body, this)) {
          return;
        }
        this.region.broadcast(
          new Event(
            EventType.CHAT,
            `${this.x} ${this.y}\n${command.body}`,
            this,
          ),
        );
        return;

      case "loc": {
        // TODO: do more cheat testing here
        const { x, y, velX, velY, dirX, dirY } = command.body;
        if (
          x < 0 ||
          x > this.region.terrain.width ||
          y < 0 ||
          y > this.region.terrain.height
        ) {
          this.log.warn("player attempted to exceed bounds of the level");
          return;
        }

        this.x = x;
        this.y = y;
        this.velX = velX;
        this.velY = velY;
        this.dirX = dirX;
        this.dirY = dirY;

        this.lastUpdate = Date.now();

        this.region.broadcast(
          new Event(
            EventType.ENTITY_UPDATE,
            entityUpdateBody(
              {
                x: this.x,
                y: this.y,
                velocity: [this.velX, this.velY],
                direction: [this.dirX, this.dirY],
              },
              this.x,
              this.y,
            ),
            this,
          ),
        );
        return;
      }

      case "use":
        this.inventory.use(command.body, this);
        return;

      case "dro":
        this.inventory.drop(this);
        return;

      case "lev": {
        // Only accept slides into one of the four adjacent regions.
        const { x, y } = command.body;
        const iXPos = this.region.x - x;
        const iYPos = this.region.y - y;
        if (
          iYPos > 1 ||
          iYPos < -1 ||
          iXPos > 1 ||
          iXPos < -1 ||
          (iXPos && iYPos)
        ) {
          return;
        }

        this.sendToLocation(
          this.region.parentID,
          this.region.type,
          x,
          y,
          this.x,
          this.y,
        );
        return;
      }
    }
  };

  onClose = () => {
    this.region.removeEntity(this);
  };

  onEvent(event: Event) {
    switch (event.type) {
      case EventType.DIRECT_ATTACK: {
        const parsed = parseEvent(event);
        if (
          parsed?.type !== EventType.DIRECT_ATTACK ||
          !isOn(this, parsed.body, ATTACK_WIGGLE_ROOM)
        ) {
          return;
        }

        const { item } = parsed.body;
        const damage = damageOf(item === "null" ? null : item);
        // A tickle. Nobody is hurt, and there is nothing to show for it.
        if (damage === 0) {
          return;
        }

        this.incrementHealth(-1 * damage);

        this.onEvent(
          new Event(
            EventType.PARTICLE_MACRO,
            "0.5 0 bloodspatter 5 local",
            null,
          ),
        );
        this.region.broadcast(
          new Event(
            EventType.PARTICLE_MACRO,
            `0.5 0 bloodspatter 5 ${this.eid}`,
            this,
          ),
        );
        return;
      }
    }

    this.send(event.toString());
  }

  send(data: string) {
    this.ws.send(data);
  }

  override tick() {
    super.tick();

    if (!this.region) {
      return;
    }

    const now = Date.now();
    const delta = now - this.lastUpdate;

    if (this.velX || this.velY) {
      let { velX, velY } = this;
      if (velX && velY) {
        velX *= Math.SQRT1_2;
        velY *= Math.SQRT1_2;
      }

      this.x += velX * PLAYER_SPEED * delta;
      this.y += velY * PLAYER_SPEED * delta;

      this.lastUpdate = now;
    }

    if (this.godMode && ((Math.random() * 3) | 0) === 0) {
      this.onEvent(
        new Event(EventType.PARTICLE_MACRO, "0.5 -0.5 godmode 3 local", null),
      );
      this.region.broadcast(
        new Event(
          EventType.PARTICLE_MACRO,
          `0.5 -0.5 godmode 3 ${this.eid}`,
          this,
        ),
      );
    }

    if (this.effectTTL) {
      this.effectTTL -= 1;
      if (!this.effectTTL) {
        this.onEvent(new Event(EventType.EFFECT_CLEAR, "", null));
      }
    }

    for (let portal of this.region.terrain.portals) {
      if (!portal.collidingWithEntity(this)) {
        continue;
      }

      this.log.debug("in contact with portal");
      const currentCoords: [number, number] = [this.x, this.y];
      let { destX, destY, target } = portal;

      if (target === "..") {
        target = this.region.parentID;
        // Empty when the player got here by teleporting; the portal's own
        // destination has to do.
        const entrance = this.coordStack.pop();
        if (entrance) {
          [destX, destY] = entrance;
          destY += 1;
        }
      } else if (target === ".") {
        target = this.region.id;
        this.coordStack.pop();
        this.coordStack.push(currentCoords);
      } else {
        target = this.region.id + "," + target;
        this.coordStack.push(currentCoords);
      }

      this.sendToLocation(...getRegionData(target), destX, destY);
      break;
    }
  }

  override setEffect = (effect: string, ttl: number) => {
    this.effectTTL = ttl;
    this.onEvent(new Event(EventType.EFFECT, effect, null));
  };

  sendToLocation(
    parentID: string | WorldType,
    type: RegionType,
    x: number,
    y: number,
    newX: number,
    newY: number,
  ) {
    const oldRegion = this.region;
    this.send("flv");
    sendEntityToLocation(this, parentID, type, x, y, newX, newY);

    if (this.region === oldRegion) {
      // `flv` made the client forget every entity and wait for a level.
      // Changing regions announces the new neighbors; staying put does not.
      for (const entity of this.region.entities) {
        if (entity === this) {
          continue;
        }
        this.onEvent(
          new Event(
            EventType.REGION_ENTRANCE,
            `${entity}\n${entity.x} ${entity.y}`,
          ),
        );
      }
    }

    this.send(`epuevt:local\n${JSON.stringify({ x: this.x, y: this.y })}`);
    this.send(`lev${this.region.toString()}`);
  }

  override incrementHealth(amount: number) {
    super.incrementHealth(amount);
    this.send(`hea${this.health}`);
  }
  override death() {
    this.region.broadcast(
      new Event(
        EventType.PARTICLE_MACRO,
        `${this.x} ${this.y} deathflake 25`,
        this,
      ),
    );

    while (this.inventory.numItems()) {
      this.inventory.drop(this);
    }

    this.sendToLocation(WorldType.Overworld, RegionType.Field, 0, 0, 50, 50);
    this.health = MAX_HEALTH;
    this.send("dea");
  }

  override updateInventory() {
    const inv = this.inventory;
    this.send(
      `inv${inv.slots.map((x, i) => `${i}:${x}:${inv.counts[i]}`).join("\n")}`,
    );
  }

  override getMetadata = () => {
    return {
      nametag: this.name,
    };
  };

  // ----- CheatTarget -----

  reply(message: string) {
    // Clients drop chat from too far away, so it has to come from here.
    this.onEvent(new Event(EventType.CHAT, `${this.x} ${this.y}\n${message}`));
  }

  setHealth(health: number) {
    this.incrementHealth(health - this.health);
  }

  setInvulnerable(invulnerable: boolean) {
    this.godMode = invulnerable;
    // Damage still counts while invulnerable, it just cannot kill. Without
    // this, a player at zero would be mortal again but never have died.
    if (!invulnerable && this.health <= 0) {
      this.setHealth(REVIVED_HEALTH);
    }
  }

  giveItem(itemCode: string) {
    const [, slot] = this.inventory.give(itemCode);
    return typeof slot === "number" ? slot : null;
  }

  teleport(
    x: number,
    y: number,
    regionID: string = this.region.id,
  ): TeleportResult {
    const regionData = getRegionData(regionID);
    const target = getRegion(...regionData);
    if (!target) {
      return "unknown-region";
    }
    if (x > target.terrain.width || y > target.terrain.height) {
      if (target !== this.region) {
        // Looking the region up cancelled any pending cleanup. Nobody is
        // going in after all, so let its next tick schedule another.
        target.cleanup = null;
      }
      return "out-of-bounds";
    }

    this.velX = 0;
    this.velY = 0;
    this.dirX = 0;
    this.dirY = 0;
    this.sendToLocation(...regionData, x, y);
    return "ok";
  }

  rename(name: string) {
    this.name = name;
    this.sendPropertyUpdate({ nametag: name });
  }

  overrideProperty(key: string, value: string) {
    this.sendPropertyUpdate({ [key]: value });
  }

  showEffect(effect: string) {
    this.onEvent(new Event(EventType.EFFECT, effect));
  }

  clearEffect() {
    this.onEvent(new Event(EventType.EFFECT_CLEAR, ""));
  }

  /** Patches this player's entity on every client, including its own. */
  private sendPropertyUpdate(update: Record<string, string>) {
    this.region.broadcast(
      new Event(
        EventType.ENTITY_UPDATE,
        entityUpdateBody(update, this.x, this.y),
        this,
      ),
    );
    this.send(`epuevt:local\n${JSON.stringify(update)}`);
  }
}
