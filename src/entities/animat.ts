import { isOn } from "../geometry.ts";
import type { EntityChanges, EntityRecord } from "../shared/messages.ts";
import type { Voice } from "../shared/voices.ts";
import { pickOne } from "../util.ts";
import { BaseBehavior } from "./components/behaviors/baseBehavior.ts";
import { InertBehavior } from "./components/behaviors/inertBehavior.ts";
import { WalkingMovement } from "./components/movement.ts";
import { Vitals } from "./components/vitals.ts";
import type { Disposition } from "./components/dispositions/disposition.ts";
import { cooldownOf, Entity } from "./entity.ts";
import { Item } from "./item.ts";
import type {
  AttackEvent,
  DepartedEvent,
  EntityDescription,
  EntityHost,
  Faction,
  Point,
  RegionView,
  SpeciesTraits,
} from "./types.ts";
import { voiceOf } from "./voice.ts";

/** How far a dead thing's belongings can land from it, in tiles per axis. */
const DROP_SCATTER = 1.5;

/** What hurts as much as can be heard: twice an ordinary blow. */
const HARD_BLOW = 20;

/**
 * Something that moves under its own power and can be hurt.
 *
 * This is the seam where movement stops and cognition starts. The player sits
 * here rather than under Sentient: it moves and it bleeds, but it carries an
 * InertBehavior, because its decisions arrive over a socket.
 */
export abstract class Animat extends Entity {
  readonly movement: WalkingMovement;
  readonly vitals: Vitals;
  readonly behavior: BaseBehavior;

  /** Resolved once at spawn, so the sprite never flickers between frames. */
  readonly image: string;
  readonly nametag: string | null;
  /** Null for whoever does not talk. */
  readonly voice: Voice | null;
  readonly traits: SpeciesTraits;

  /** When we have recovered from our last blow. */
  private readyAt = -Infinity;

  /**
   * A method rather than an abstract getter only because TypeScript forbids
   * reading abstract *properties* during construction (TS2715) — a subclass
   * getter could touch fields that are not initialized yet. Abstract methods
   * are allowed, and the leaf stays declarative either way.
   */
  protected abstract getTraits(): SpeciesTraits;

  constructor(host: EntityHost) {
    super(host);
    const traits = this.getTraits();
    this.traits = traits;
    [this.width, this.height] = traits.size;
    this.movement = new WalkingMovement(traits.speed);
    this.vitals = new Vitals(traits.health);
    const { image, names, voice } = pickOne(traits.looks, this.rng);
    this.image = image;
    this.nametag = names === undefined ? null : pickOne(names, this.rng);
    this.voice = voice ? this.ownVoice(voice) : null;
    this.behavior = this.createBehavior();
  }

  /** Overridden to narrow both the instance and the declared type. */
  protected createBehavior(): BaseBehavior {
    return new InertBehavior(this);
  }

  /** Two of a kind do not sound the same. */
  protected ownVoice(voice: Voice): Voice {
    return voiceOf(voice, this.eid);
  }

  get disposition(): Disposition {
    return this.traits.disposition;
  }

  override get faction(): Faction | null {
    return this.traits.faction ?? null;
  }

  override tick(now: number, view: RegionView): void {
    super.tick(now, view);
    if (this.gone) {
      return;
    }

    this.integrate(now);
    this.behavior.decide(now, view);

    // One frame per tick however many times movement changed during it. After
    // the decision, so that a turn goes out from the spot it was made at and
    // clients do not spend a tick extrapolating the old course.
    if (this.movement.takeChanged()) {
      this.broadcastLocation();
    }
  }

  /** Split out for the player, whose client may take it where others cannot go. */
  protected integrate(now: number): void {
    const moved = this.movement.integrate(now, this, this.host);
    this.x = moved.x;
    this.y = moved.y;
  }

  protected override onDeparted(events: readonly DepartedEvent[]): void {
    for (const event of events) {
      this.behavior.forget(event.source);
    }
  }

  override hitsMe(event: AttackEvent): boolean {
    const { packLeeway, weapon } = this.traits;
    if (packLeeway === undefined || event.blow.weapon !== weapon) {
      return super.hitsMe(event);
    }
    return isOn(this, event, { x: packLeeway, y: packLeeway });
  }

  /**
   * Damage always lands. Dispositions decide who an entity *targets*, never what
   * is allowed to hurt it — that is what lets allies brawl by accident.
   *
   * Every attack in earshot arrives here; `hitsMe` decides which ones
   * connected. The behavior sees all of them, so a guard can react to a swing
   * that missed.
   */
  protected override onAttack(events: readonly AttackEvent[]): void {
    let taken = 0;
    for (const event of events) {
      if (this.hitsMe(event)) {
        taken += this.vitals.apply(event.blow);
      }
    }
    if (taken > 0) {
      this.onHurt(taken);
    }
    if (this.vitals.dead) {
      this.die();
      return;
    }
    this.behavior.threatened(events);
  }

  /**
   * Strikes at a spot, unless we have yet to recover from the last blow. How
   * long that takes depends on the weapon it was struck with, so neither
   * another weapon nor another target makes us any quicker.
   *
   * Nobody has to time their blows: try as often as you like, and those that
   * come too soon are ignored, not put off. Returns whether this one was struck.
   */
  protected strike({ x, y }: Point, weapon: string | null): boolean {
    const now = this.clock();
    if (now < this.readyAt) {
      return false;
    }
    this.readyAt = now + cooldownOf(weapon);
    this.emit({ type: "attack", x, y, weapon });
    return true;
  }

  protected onHurt(damage: number): void {
    this.emit({ type: "particles", ...this.blood(), on: this.eid });
    const force = Math.min(damage / HARD_BLOW, 1);
    this.sound(this.traits.hurtSound ?? "hit_grunt", { force });
  }

  protected blood() {
    return { macro: this.traits.hurtParticle, count: 5, x: 0.5, y: 0 };
  }

  die(): void {
    if (this.gone) {
      return;
    }
    this.log.debug("died");
    this.emit({ type: "entityDied" });
    this.dropItems(this.drops());
    this.remove();
  }

  /** Item codes scattered on death. */
  protected drops(): readonly string[] {
    return [];
  }

  protected dropItems(codes: readonly string[]): void {
    for (const code of codes) {
      // A bad item code costs us that item. It must not keep us from leaving,
      // or the region would be ticking a corpse.
      try {
        this.dropItem(code);
      } catch (err) {
        this.log.error({ err, code }, "could not drop item");
      }
    }
  }

  /** Lands somewhere nearby, so several drops do not stack on one spot. */
  protected dropItem(code: string): void {
    const scatter = () => (this.rng.uniform() * 2 - 1) * DROP_SCATTER;
    Item.toss(this.host, code, this, scatter(), scatter());
  }

  broadcastLocation(): void {
    this.emit({ type: "entityUpdated", changes: this.locationUpdate() });
  }

  protected locationUpdate(): EntityChanges {
    return {
      x: this.x,
      y: this.y,
      velocity: [this.movement.velX, this.movement.velY],
      direction: [this.movement.dirX, this.movement.dirY],
      ...this.describe(),
    };
  }

  /**
   * Includes which way we are going, for whoever arrives while we are already
   * on the move: a client that enters mid-stride hears nothing more until we
   * next change direction. And our voice, which is not worth repeating after
   * that.
   */
  override snapshot(): EntityRecord {
    return {
      ...super.snapshot(),
      velocity: [this.movement.velX, this.movement.velY],
      direction: [this.movement.dirX, this.movement.dirY],
      ...(this.voice && { voice: this.voice }),
    };
  }

  override describe(): EntityDescription {
    return {
      proto: this.traits.proto,
      image: this.image,
      speed: this.traits.speed,
      ...(this.nametag === null ? {} : { nametag: this.nametag }),
    };
  }
}
