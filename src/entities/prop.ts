import type { WorldSound } from "../shared/worldSounds.ts";
import { Entity } from "./entity.ts";
import type { AttackEvent, Point } from "./types.ts";

/**
 * Scenery that breaks.
 *
 * Deliberately not an Animat: props have no Vitals, because they are not
 * alive. A chest has never had hit points — it reacts to a blow inside its
 * hitbox and eventually removes itself. Giving it a health bar would be
 * modelling a hack rather than the game.
 *
 * Each prop declares its own `wiggleRoom`, which is the same mechanism every
 * entity uses to answer `hitsMe` — props just have tighter boxes than
 * creatures do.
 */
export abstract class Prop extends Entity {
  protected override onAttack(events: readonly AttackEvent[]): void {
    for (const event of events) {
      // A blow that carries no damage cannot break anything.
      if (event.blow.damage === 0 || !this.hitsMe(event)) {
        continue;
      }
      this.onStruck(event);
      if (this.gone) {
        return;
      }
    }
  }

  /**
   * What to do about one landed blow. Per blow rather than per batch because
   * a chest empties one item at a time; implementations may call `remove`.
   */
  protected abstract onStruck(event: AttackEvent): void;

  protected shatter(sound: WorldSound): void {
    this.sound(sound);
    this.remove();
  }

  protected abstract override get wiggleRoom(): Point;
}
