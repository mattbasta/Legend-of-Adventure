import type * as websocket from "ws";

import { EntityType } from "../types.ts";
import { Animat } from "./animat.ts";
import { Inert } from "./components/dispositions/inert.ts";
import type { AttackEvent, EntityHost, SpeciesTraits, Step } from "./types.ts";

export const MAX_HEALTH = 100;
export const PLAYER_SPEED = 0.0075;

/**
 * The player's traits exist so Animat has something to read; the disposition
 * is Inert because nothing on the server ever decides anything here.
 */
const PLAYER: SpeciesTraits = {
  health: MAX_HEALTH,
  size: [1, 1],
  speed: PLAYER_SPEED,
  proto: "avatar",
  image: "avatar",
  hurtParticle: "bloodspatter",
  disposition: new Inert(),
};

/**
 * A connected player.
 *
 * Stops at Animat on purpose. It moves and it bleeds, so it wants movement
 * and vitals — but its decisions arrive over a socket, so it carries an
 * InertBehavior (Animat's default) and never gains an Attention or a Pathing
 * that could act on its behalf.
 */
export class Player extends Animat {
  readonly ws: websocket.WebSocket;
  name = "Player";

  override get type(): EntityType {
    return EntityType.player;
  }

  protected override getTraits(): SpeciesTraits {
    return PLAYER;
  }

  constructor(host: EntityHost, connection: websocket.WebSocket) {
    super(host);
    this.ws = connection;

    // TODO: protocol wiring lives in src/player.ts today — inbound command
    // parsing (parseClientCommand), portals, inventory, level frames. Move it
    // here once the region exposes an EntityHost.
  }

  /**
   * Movement is client-authoritative: the client integrates and reports, and
   * the server validates. Everything else about the tick still applies.
   */
  protected override integrate(_now: number): void {}

  /** Applied from a validated `loc` frame rather than integrated. */
  moveTo(x: number, y: number, velocity: Step, direction: Step): void {
    this.x = x;
    this.y = y;
    this.movement.velX = velocity[0];
    this.movement.velY = velocity[1];
    this.movement.dirX = direction[0];
    this.movement.dirY = direction[1];
    this.movement.discardElapsed(this.clock());
    this.broadcastLocation();
  }

  protected override onAttack(events: readonly AttackEvent[]): void {
    super.onAttack(events);
    this.send(`hea${this.vitals.health}`);
  }

  override die(): void {
    // Players respawn rather than being removed.
    // TODO: drop inventory, teleport to the spawn region, restore health.
    this.vitals.restore();
    this.send("dea");
  }

  send(data: string): void {
    this.ws.send(data);
  }
}
