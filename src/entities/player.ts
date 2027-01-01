import { randomInt } from "node:crypto";

import {
  type CheatTarget,
  handleCheat,
  type TeleportResult,
} from "../cheats.ts";
import type { ClientConnection } from "../clientConnection.ts";
import type { RegionEvent, Unsigned } from "../events.ts";
import { middleOf } from "../geometry.ts";
import { Inventory, type ItemUser, type OwnParticles } from "../inventory.ts";
import { getRegion, getRegionData, type Region } from "../regions.ts";
import { LOCAL_EID } from "../shared/localEid.ts";
import type {
  ClientMessage,
  EntityChanges,
  OfType,
  ServerMessage,
} from "../shared/messages.ts";
import { PROTOCOL_VERSION } from "../shared/protocolVersion.ts";
import { type Voice, VOICES } from "../shared/voices.ts";
import type { SoundArgs, WorldSound } from "../shared/worldSounds.ts";
import { RegionType, WorldType } from "../terrainGen/constants.ts";
import { EntityType } from "../types.ts";
import { absurd, clamp } from "../util.ts";
import type { Viewer } from "../viewer.ts";
import { Animat } from "./animat.ts";
import { Inert } from "./components/dispositions/inert.ts";
import { type TaskId, weightOf } from "./entity.ts";
import type {
  EntityDescription,
  EntityId,
  Point,
  RegionView,
  SpeciesTraits,
} from "./types.ts";
import { voiceOf } from "./voice.ts";

export const MAX_HEALTH = 100;
/** One heart on the client; any less barely shows. */
const REVIVED_HEALTH = 10;
export const PLAYER_INVENTORY_SIZE = 5;
/** In tiles per millisecond, the same as the client moves itself. */
export const PLAYER_SPEED = 0.0075;

const STARTING_ITEMS = ["wsw.sharp.12", "f5", "f5"];

/** Without those that look alike, since people type eids into address bars. */
const EID_LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const EID_RANDOM_LENGTH = 8;

/** Where the dead wake up, in the spawn region. */
const RESPAWN_POINT: Point = { x: 50, y: 50 };

/** How far a player's voice may be from the usual one, in semitones. */
const VOICE_SPREAD = 3;

/** The odds, each tick, that somebody in god mode gives off a sparkle. */
const SPARKLE_ODDS = 1 / 3;

/**
 * The player's traits exist so Animat has something to read; the disposition
 * is Inert because nothing on the server ever decides anything here.
 */
const PLAYER: SpeciesTraits = {
  health: MAX_HEALTH,
  size: [1, 1],
  speed: PLAYER_SPEED,
  proto: "avatar",
  looks: { image: "avatar", voice: VOICES.player },
  hurtParticle: "bloodspatter",
  disposition: new Inert(),
};

/** What it sounds like to get from one type of region into another. */
const passageSound = (...types: RegionType[]): WorldSound =>
  types.some((type) => type === RegionType.House || type === RegionType.Shop)
    ? "door"
    : "portal";

/** Always a valid ID, so there is always a region. */
const spawnRegion = (): Region =>
  getRegion(WorldType.Overworld, RegionType.Field, 0, 0)!;

/**
 * A connected player.
 *
 * Stops at Animat on purpose. It moves and it bleeds, so it wants movement
 * and vitals — but its decisions arrive over a connection, so it carries an
 * InertBehavior (Animat's default) and never gains an Attention or a Pathing
 * that could act on its behalf.
 *
 * Its own client calls it "local" rather than by its eid, and is told about it
 * directly: broadcasts skip whoever they come from.
 */
export class Player extends Animat implements CheatTarget, ItemUser {
  /** Players change regions, so they need more of theirs than most. */
  declare host: Region;

  private readonly connection: ClientConnection;
  readonly inventory = new Inventory(this, PLAYER_INVENTORY_SIZE);
  private name = "Player";

  /** Where to come out again, one for each portal gone through. */
  private readonly entrances: Point[] = [];
  /** The end of whatever effect we are under, if it is going to have one. */
  private effectEnd: TaskId | null = null;
  private currentEffect: string | null = null;

  /** Whoever is looking over our shoulder. */
  private readonly viewers = new Set<Viewer>();

  override get type(): EntityType {
    return EntityType.player;
  }

  protected override getTraits(): SpeciesTraits {
    return PLAYER;
  }

  constructor(connection: ClientConnection) {
    super(spawnRegion());
    this.connection = connection;

    // The client starts itself in the middle of the first level and reports
    // nothing until it moves, so start from the same place.
    this.x = this.region.width / 2;
    this.y = this.region.height / 2;

    connection.listen({
      message: (message) => this.obey(message),
      // Well-formed messages are the client's job; anything else is either a
      // bug or a cheat attempt.
      rejected: ({ issues }) =>
        this.log.warn({ issues }, "rejected malformed client message"),
      close: () => this.remove(),
    });

    this.send({ type: "hello", version: PROTOCOL_VERSION });
    for (const code of STARTING_ITEMS) {
      this.inventory.give(code);
    }
    this.region.add(this);
    this.showLevel();
    this.send({
      type: "entityUpdated",
      origin: LOCAL_EID,
      changes: this.voiceUpdate(),
    });
  }

  /** There are more players than people of any other kind, and all look alike. */
  protected override ownVoice(voice: Voice): Voice {
    return voiceOf(voice, this.eid, VOICE_SPREAD);
  }

  private voiceUpdate(): EntityChanges {
    return this.voice ? { voice: this.voice } : {};
  }

  /**
   * Whoever has our eid can watch us, so it must be hard to guess, and never
   * belong to somebody else after a restart. That goes for players only: an eid
   * also seeds the randomness of its owner, and that of everything else is to
   * stay the same from run to run.
   */
  protected override createEid(): EntityId {
    const random = Array.from(
      { length: EID_RANDOM_LENGTH },
      () => EID_LETTERS[randomInt(EID_LETTERS.length)],
    );
    return `${super.createEid()}-${random.join("")}`;
  }

  get region(): Region {
    return this.host;
  }

  get health(): number {
    return this.vitals.health;
  }

  // ----- from the client --------------------------------------------------

  private obey(message: ClientMessage): void {
    switch (message.type) {
      case "cycle":
        this.inventory.cycle(message.to);
        return;

      case "chat":
        if (!handleCheat(message.text, this)) {
          const { x, y } = this;
          this.emit({ type: "chat", x, y, text: message.text });
        }
        return;

      case "move":
        this.moveTo(message);
        return;

      case "use":
        this.inventory.use(message.slot, this);
        return;

      case "drop":
        this.inventory.drop(this);
        return;

      case "slide":
        this.slideTo(message);
        return;

      default:
        absurd(message);
    }
  }

  /** Movement is client-authoritative: the client reports, and we validate. */
  private moveTo({
    x,
    y,
    velocity,
    direction,
  }: OfType<ClientMessage, "move">): void {
    // TODO: do more cheat testing here
    if (x < 0 || x > this.region.width || y < 0 || y > this.region.height) {
      this.log.warn("player attempted to exceed bounds of the level");
      return;
    }

    this.x = x;
    this.y = y;
    this.movement.adopt(velocity, direction);
    this.movement.discardElapsed(this.clock());
    this.broadcastLocation();
  }

  /** Swings at whatever is within reach, however often the client asks. */
  attack(weapon: string): void {
    if (this.strike(middleOf(this), weapon)) {
      this.sound("weapon_swing", { weight: weightOf(weapon) });
    }
  }

  /** Walks off the edge of one region and into the one beside it. */
  private slideTo({ x, y, arrival }: OfType<ClientMessage, "slide">): void {
    const { parentID, type, instance } = this.region;
    const dx = Math.abs(this.region.x - x);
    const dy = Math.abs(this.region.y - y);
    if (dx > 1 || dy > 1 || (dx && dy)) {
      return;
    }
    // Regions next to each other are of the same size.
    this.sendToLocation(parentID, type, x, y, instance, {
      x: clamp(arrival.x, 0, this.region.width),
      y: clamp(arrival.y, 0, this.region.height),
    });
  }

  // ----- to the client ----------------------------------------------------

  /** Tells our own client something that nobody else gets to hear. */
  private send(message: ServerMessage): void {
    this.connection.send(message);
  }

  private showViewers(message: ServerMessage): void {
    for (const viewer of this.viewers) {
      viewer.see(message);
    }
  }

  /** Tells our own client something that it sees, so our viewers do too. */
  private show(message: ServerMessage): void {
    this.send(message);
    this.showViewers(message);
  }

  private showLevel(): void {
    this.show(this.levelMessage());
  }

  private levelMessage(): OfType<ServerMessage, "level"> {
    return { type: "level", level: this.region.describe() };
  }

  /** What reaches us, our client gets to see. */
  override receive(event: RegionEvent): void {
    if (this.gone) {
      return;
    }
    super.receive(event);
    // Clients have no use for blows, only for what comes of them.
    if (event.type !== "attack") {
      this.show(event);
    }
  }

  // ----- to whoever is watching -------------------------------------------

  /**
   * Shows somebody everything that our client gets to see, and us with it,
   * from now until they stop watching or we are gone. They follow us from
   * region to region.
   *
   * It begins with how things stand, like the messages on entering a region.
   * What only concerns whoever is playing us is left out: our health, what we
   * carry, and the replies to slash commands.
   */
  watch(viewer: Viewer): void {
    if (this.gone) {
      viewer.playerLeft();
      return;
    }
    const changes = {
      ...this.describe(),
      ...this.locationUpdate(),
      ...this.voiceUpdate(),
    };
    const howThingsStand: ServerMessage[] = [
      ...this.region.introductionsFor(this),
      { type: "entityUpdated", origin: LOCAL_EID, changes },
      { type: "effect", effect: this.currentEffect },
      this.levelMessage(),
    ];
    this.viewers.add(viewer);
    for (const message of howThingsStand) {
      viewer.see(message);
    }
  }

  unwatch(viewer: Viewer): void {
    this.viewers.delete(viewer);
  }

  /** Our client knows what we do before we do it, but our viewers do not. */
  override emit(event: Unsigned<RegionEvent>): void {
    super.emit(event);
    if (event.type === "attack") {
      return;
    }
    const isOnUs = event.type === "particles" && event.on === this.eid;
    this.showViewers({
      ...event,
      origin: LOCAL_EID,
      ...(isOnUs && { on: LOCAL_EID }),
    });
  }

  override remove(): void {
    if (this.gone) {
      return;
    }
    super.remove();
    const viewers = [...this.viewers];
    this.viewers.clear();
    for (const viewer of viewers) {
      viewer.playerLeft();
    }
  }

  private sendHealth(): void {
    this.send({ type: "health", health: this.health });
  }

  updateInventory(): void {
    const { slots, counts } = this.inventory;
    this.send({
      type: "inventory",
      slots: slots.map((code, i) =>
        code === null ? null : { code, count: counts[i]! },
      ),
    });
  }

  showParticles(particles: OwnParticles): void {
    this.showOwnParticles(particles);
    this.emit({ type: "particles", ...particles, on: this.eid });
  }

  private showOwnParticles(particles: OwnParticles): void {
    const on = LOCAL_EID;
    this.send({ type: "particles", origin: null, ...particles, on });
  }

  /** Our own client is told as well, of whatever we sound like. */
  override sound<Name extends WorldSound>(
    name: Name,
    args?: SoundArgs<Name>,
  ): void {
    const { x, y } = this;
    this.send({
      type: "sound",
      origin: LOCAL_EID,
      sound: name,
      x,
      y,
      ...(args && { args }),
    });
    super.sound(name, args);
  }

  // ----- each tick --------------------------------------------------------

  override tick(now: number, view: RegionView): void {
    const { region } = this;
    super.tick(now, view);
    if (this.gone || this.region !== region) {
      // The latter if we died of something, and woke up elsewhere.
      return;
    }

    if (this.vitals.immortal && this.rng.uniform() < SPARKLE_ODDS) {
      this.showParticles({ macro: "godmode", count: 3, x: 0.5, y: -0.5 });
    }
    this.checkPortals();
  }

  /**
   * Clients report where they are only when they turn or stop. In between we
   * keep up by walking on at the same speed, and need not look for walls:
   * a client that runs into one stops, and says so.
   */
  protected override integrate(now: number): void {
    const { x, y } = this.movement.travel(now, this);
    this.x = clamp(x, 0, this.region.width);
    this.y = clamp(y, 0, this.region.height);
  }

  private checkPortals(): void {
    for (const portal of this.region.terrain.portals) {
      if (!portal.collidingWithEntity(this)) {
        continue;
      }

      this.log.debug("in contact with portal");
      // A tile clear of the portal, or it would take us right back.
      const doorstep = {
        x: this.x,
        y: portal.y + portal.height + this.height + 1,
      };
      let destination = { x: portal.destX, y: portal.destY };
      let target: string;

      if (portal.target === "..") {
        target = this.region.parentID;
        // There is none when the player got here by teleporting; the portal's
        // own destination has to do.
        const entrance = this.entrances.pop();
        if (entrance) {
          destination = entrance;
        }
      } else if (portal.target === ".") {
        target = this.region.id;
        this.entrances.pop();
        this.entrances.push(doorstep);
      } else {
        target = `${this.region.id},${portal.target}`;
        this.entrances.push(doorstep);
      }

      const region = getRegionData(target);
      const sound = passageSound(this.region.type, region[1]);
      this.sound(sound);
      // Our client lets go of its keys, but we would walk on until it said so.
      this.halt();
      this.sendToLocation(...region, destination);
      // For those at the other end. We have only just heard it, and so have
      // our viewers, hence past our own `emit`.
      const { x, y } = this;
      super.emit({ type: "sound", sound, x, y });
      return;
    }
  }

  // ----- getting about ----------------------------------------------------

  /** Stands still, without telling anybody. */
  private halt(): void {
    const { dirX, dirY } = this.movement;
    this.movement.adopt([0, 0], [dirX, dirY]);
  }

  private sendToLocation(
    parentID: string,
    type: RegionType,
    x: number,
    y: number,
    instance: number | null,
    destination: Point,
  ): void {
    const region = getRegion(parentID, type, x, y, instance);
    if (region) {
      this.enter(region, destination);
      return;
    }
    this.log.error(
      { parentID, type, x, y },
      "requested region that does not exist",
    );
    // The client may already be waiting for a level, so show it this one.
    this.enter(this.region, this);
  }

  /** Puts us somewhere else, be it in this region or in another. */
  private enter(region: Region, { x, y }: Point): void {
    // Makes the client forget every entity it knows and wait for a level, so
    // it always has to be followed by both.
    this.show({ type: "leavingLevel" });

    const staying = region === this.region;
    if (!staying) {
      // Not `this.remove()`, which is for good.
      this.region.remove(this);
      // Blows struck back there have missed us.
      this.inbox.clear();
      this.host = region;
    }

    this.x = x;
    this.y = y;
    this.movement.discardElapsed(this.clock());

    if (staying) {
      // Not to our viewers, who are told below, after they have forgotten and
      // met everybody.
      super.emit({ type: "entityUpdated", changes: this.locationUpdate() });
      region.introduce(this);
    } else {
      region.add(this);
    }

    const arrival = { type: "entityUpdated", origin: LOCAL_EID } as const;
    this.send({ ...arrival, changes: { x, y } });
    // Our client goes on walking if we got here on foot and its keys are down.
    // The others have to be told whether we do.
    this.showViewers({ ...arrival, changes: this.locationUpdate() });
    this.showLevel();
  }

  // ----- health -----------------------------------------------------------

  protected override onHurt(damage: number): void {
    super.onHurt(damage);
    this.showOwnParticles(this.blood());
    this.sendHealth();
  }

  heal(amount: number): boolean {
    if (this.vitals.full) {
      return false;
    }
    this.vitals.heal(amount);
    this.sendHealth();
    return true;
  }

  /**
   * Players wake up in the spawn region rather than being removed. That is why
   * there is no `entityDied`, upon which clients would remove them.
   */
  override die(): void {
    this.log.debug("died");
    const { x, y } = this;
    this.emit({
      type: "particles",
      macro: "deathflake",
      count: 25,
      x,
      y,
      on: null,
    });
    this.dropItems(this.inventory.takeAll());

    this.entrances.length = 0;
    this.enter(spawnRegion(), RESPAWN_POINT);
    this.vitals.restore();
    this.show({ type: "youDied" });
    this.sendHealth();
  }

  setEffect(effect: string, ms: number): void {
    this.showEffect(effect);
    this.effectEnd = this.schedule(() => this.clearEffect(), ms);
  }

  // ----- what others see --------------------------------------------------

  override describe(): EntityDescription {
    return { ...super.describe(), nametag: this.name };
  }

  /** Only where we are, or every step would undo what `/epu` has changed. */
  protected override locationUpdate(): EntityChanges {
    const { velX, velY, dirX, dirY } = this.movement;
    return {
      x: this.x,
      y: this.y,
      velocity: [velX, velY],
      direction: [dirX, dirY],
    };
  }

  // ----- CheatTarget ------------------------------------------------------

  reply(message: string): void {
    // Clients drop chat from too far away, so it has to come from here.
    const { x, y } = this;
    this.send({ type: "chat", origin: null, x, y, text: message });
  }

  setHealth(health: number): void {
    this.vitals.set(health);
    if (this.vitals.dead) {
      this.die();
      return;
    }
    this.sendHealth();
  }

  setInvulnerable(invulnerable: boolean): void {
    this.vitals.immortal = invulnerable;
    // Damage still counts while invulnerable, it just cannot kill. Without
    // this, a player at zero would be mortal again but never have died.
    if (this.vitals.dead) {
      this.setHealth(REVIVED_HEALTH);
    }
  }

  giveItem(itemCode: string): number | null {
    const [, slot] = this.inventory.give(itemCode);
    return slot;
  }

  override pickUp(itemCode: string): boolean {
    const taken = this.giveItem(itemCode) !== null;
    if (taken) {
      this.sound("item_pickup");
    }
    return taken;
  }

  teleport(
    x: number,
    y: number,
    regionID: string = this.region.id,
  ): TeleportResult {
    const target = getRegion(...getRegionData(regionID));
    if (!target) {
      return "unknown-region";
    }
    if (x > target.width || y > target.height) {
      if (target !== this.region) {
        // Looking the region up cancelled any pending cleanup. Nobody is
        // going in after all, so let its next tick schedule another.
        target.cleanup = null;
      }
      return "out-of-bounds";
    }

    this.halt();
    this.enter(target, { x, y });
    return "ok";
  }

  rename(name: string): void {
    this.name = name;
    const update = {
      type: "entityUpdated",
      changes: { nametag: name },
    } as const;
    this.emit(update);
    this.send({ ...update, origin: LOCAL_EID });
  }

  overrideProperty(key: string, value: string): void {
    const override = { type: "entityOverridden", key, value } as const;
    this.emit(override);
    this.send({ ...override, origin: LOCAL_EID });
  }

  showEffect(effect: string): void {
    this.cancelEffectEnd();
    this.changeEffect(effect);
  }

  clearEffect(): void {
    this.cancelEffectEnd();
    this.changeEffect(null);
  }

  private changeEffect(effect: string | null): void {
    this.currentEffect = effect;
    this.show({ type: "effect", effect });
  }

  /** Calls off the end of the current effect, which is about to be replaced. */
  private cancelEffectEnd(): void {
    if (this.effectEnd !== null) {
      this.unschedule(this.effectEnd);
      this.effectEnd = null;
    }
  }
}
