import { EventType } from "../events.ts";
import { Animat } from "./animat.ts";
import { Attention } from "./components/attention.ts";
import { SentientBehavior } from "./components/behaviors/sentientBehavior.ts";
import type { Pathing, PathingContext } from "./components/pathing/pathing.ts";
import { VectorFieldPathing } from "./components/pathing/vectorFieldPathing.ts";
import type { EntityHost, HeardEvent, Sighting } from "./types.ts";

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
    return { at: this, width: this.width, height: this.height };
  }

  protected override onHeard(events: readonly HeardEvent[]): void {
    for (const _event of this.behavior.filterAttention(events)) {
      // TODO: hand to Speech once Person exists. Animals have no speech, so
      // there is nothing to do at this layer.
    }
  }

  /** Throws a blow at whatever we have cornered. */
  attack(target: Sighting): void {
    this.emit(
      EventType.DIRECT_ATTACK,
      `${target.x} ${target.y} ${this.traits.weapon ?? "null"}`,
    );
  }
}
