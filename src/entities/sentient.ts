import { EventType } from "../events.ts";
import { middleOf } from "../geometry.ts";
import { Animat } from "./animat.ts";
import { ATTACK_COOLDOWN_MS } from "./constants.ts";
import { Attention } from "./components/attention.ts";
import { SentientBehavior } from "./components/behaviors/sentientBehavior.ts";
import type { Pathing, PathingContext } from "./components/pathing/pathing.ts";
import { VectorFieldPathing } from "./components/pathing/vectorFieldPathing.ts";
import type { EntityHost, Sighting } from "./types.ts";

/**
 * Something that perceives, attends and decides.
 *
 * All the behavior plumbing — decide on tick, forget on departure, threatened
 * on being hit — is inherited from Animat unchanged. The only thing this
 * layer does is narrow the behavior slot and add the components a
 * SentientBehavior needs to do its job.
 */
export abstract class Sentient extends Animat {
  readonly attention = new Attention();
  readonly pathing: Pathing;
  private lastAttack = -Infinity;

  /** Narrowed: anything sentient decides with a SentientBehavior or better. */
  declare readonly behavior: SentientBehavior;

  constructor(host: EntityHost) {
    super(host);
    this.pathing = this.createPathing();
  }

  protected override createBehavior(): SentientBehavior {
    return new SentientBehavior(this);
  }

  /** Animals use the vector field; people override this with A*. */
  protected createPathing(): Pathing {
    return new VectorFieldPathing();
  }

  get pathingContext(): PathingContext {
    return {
      at: this,
      width: this.width,
      height: this.height,
      hitmap: this.host.hitmap,
      rng: this.rng,
    };
  }

  /** Somebody drifting goes right up to walls, and must be stopped by them. */
  protected override integrate(now: number): void {
    const at = { x: this.x, y: this.y };
    super.integrate(now);
    if (this.behavior.drifting) {
      const { x, y } = this.pathing.confine(
        { ...this.pathingContext, at },
        this,
      );
      this.x = x;
      this.y = y;
    }
  }

  /**
   * Throws a blow at whatever we have cornered, unless it is too soon after
   * the last one. Changing targets does not make us any quicker.
   */
  attack(target: Sighting): void {
    const now = this.clock();
    if (now - this.lastAttack < ATTACK_COOLDOWN_MS) {
      return;
    }
    this.lastAttack = now;
    const { x, y } = middleOf(target);
    this.emit(
      EventType.DIRECT_ATTACK,
      `${x} ${y} ${this.traits.weapon ?? "null"}`,
    );
  }
}
