import { distanceBetween, middleOf } from "../../../geometry.ts";
import { nearestTo } from "../../../util.ts";
import { SOLDIER_WEAPON } from "../../constants.ts";
import type { AttackEvent } from "../../types.ts";
import { SentientBehavior } from "./sentientBehavior.ts";

/** How far away an attack can be and still be a guard's business. */
const GUARD_DISTANCE = 50;

/** Whether a blow is one that a guard would do something about. */
const isCrime = ({ blow }: AttackEvent): boolean =>
  // Judged by what the blow carries, not by what it took, so swinging at
  // someone and missing counts, and so does hitting someone it cannot hurt. A
  // tickle carries nothing, which is how the bully gets away with it.
  blow.damage > 0 &&
  // Another guard doing its job. Blows go wide in a crowd, and without this
  // the first one to do so would set the whole garrison on each other.
  blow.weapon !== SOLDIER_WEAPON;

/**
 * Stands where it is until it sees something its disposition hunts, or somebody
 * strikes a blow, at anyone, and then goes after whoever that was.
 *
 * The blows are why it overrides `threatened`. They are events: neither a
 * sighting nor being hurt, which are all a disposition is asked about.
 */
export class GuardBehavior extends SentientBehavior {
  /**
   * As far as it notices attacks. `soldier.js` noticed them from 50 tiles off
   * too, but kept the 15 at which everyone gives up a chase, so it forgot
   * about anything further away than that on its very next tick.
   */
  protected override get pursuitRange(): number {
    return GUARD_DISTANCE;
  }

  override threatened(events: readonly AttackEvent[]): void {
    const crimes = events.filter(isCrime);

    // Being hit ourselves comes first, and displaces whoever we were after.
    // It may also be one blow too many, and then we are off.
    super.threatened(crimes);

    // One at a time, though, for attacks on others. `soldier.js` turned to
    // whoever struck last, so two attackers trading blows with someone could
    // keep it running back and forth between them.
    if (this.current.kind === "chasing" || this.current.kind === "fleeing") {
      return;
    }
    // A blow lands within reach of whoever struck it, so where it landed is
    // as good as where they are.
    const here = middleOf(this.self);
    const nearest = nearestTo(here, crimes);
    if (nearest && distanceBetween(here, nearest) <= GUARD_DISTANCE) {
      this.chase(nearest.source);
    }
  }

  /** Guards do not leave their post to stretch their legs. */
  override wander(): void {}
}
