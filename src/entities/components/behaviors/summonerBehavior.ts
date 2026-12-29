import { EventType } from "../../../events.ts";
import { EntityType } from "../../../types.ts";
import { entityUpdateBody } from "../../../wire.ts";
import { ENTITY_VISION } from "../../constants.ts";
import type { EntityId, Point } from "../../types.ts";
import { SentientBehavior } from "./sentientBehavior.ts";

/** The longest it goes between summonings, or between looks for a player. */
const MAX_SUMMON_INTERVAL_MS = 10_000;
/** How long it shakes before anything appears. */
const SHAKE_MS = 2_500;

/** The most that one summoning brings, the least being one. */
const MAX_PER_SUMMONING = 3;
/** How far off they appear, at most, along each axis. */
const SUMMON_RADIUS = 5;
/** How many spots to try for each one before giving up on it. */
const MAX_PLACEMENT_TRIES = 25;

/**
 * How many of its own zombies may be up and about at a time.
 *
 * The original had no limit, and so raised one every four seconds or so for as
 * long as a player stayed in the region: over a hundred in ten minutes. Six is
 * two good summonings, which is plenty to be chased by, and killing them makes
 * room for more.
 */
const MAX_BROOD = 6;

/**
 * Wanders, and every so often raises the dead, if there is a player to see it.
 *
 * Summoning runs alongside the usual moods rather than being one of them. It
 * stops an idle or drifting summoner in its tracks, but one that is running
 * for its life shakes and summons on the run, as `death_waker.js` did.
 */
export class SummonerBehavior extends SentientBehavior {
  private shaking = false;
  /** Those we raised that were still around when we last looked. */
  private readonly brood = new Set<EntityId>();

  /** The client-side animation to show: it shakes while summoning. */
  get animation(): "shake" | null {
    return this.shaking ? "shake" : null;
  }

  /** Starts the cycle. Species call this once; it sustains itself. */
  scheduleSummoning(): void {
    this.self.schedule(
      () => this.trySummoning(),
      this.self.rng.uniform() * MAX_SUMMON_INTERVAL_MS,
    );
  }

  /** Not mid-summoning. `finishSummoning` sets us going again afterwards. */
  override wander(): void {
    if (!this.shaking) {
      super.wander();
    }
  }

  private trySummoning(): void {
    if (!this.seesPlayer() || this.vacancies() === 0) {
      this.scheduleSummoning();
      return;
    }
    this.shaking = true;
    this.pause(SHAKE_MS);
    this.broadcastShaking();
    this.self.schedule(() => this.finishSummoning(), SHAKE_MS);
  }

  /** Goes ahead even if the player has left: it is too late to stop. */
  private finishSummoning(): void {
    const wanted = 1 + ((this.self.rng.uniform() * MAX_PER_SUMMONING) | 0);
    const count = Math.min(wanted, this.vacancies());
    for (let i = 0; i < count; i++) {
      this.raiseOne();
    }

    this.shaking = false;
    this.broadcastShaking();
    this.wander();
    this.scheduleSummoning();
  }

  private raiseOne(): void {
    const spot = this.findSpot();
    if (!spot) {
      this.self.log.debug("found no space to summon into");
      return;
    }
    const eid = this.self.host.spawn(EntityType.zombie, spot.x, spot.y);
    if (eid !== null) {
      this.brood.add(eid);
    }
  }

  /**
   * Somewhere nearby with room to stand, or null if there seems to be none.
   *
   * The original seeded its dice with where it stood, so everything raised in
   * one summoning appeared on the very same spot. Ours are its own.
   */
  private findSpot(): Point | null {
    const { x, y, width, height, host, rng } = this.self;
    const offset = () => (rng.uniform() * 2 - 1) * SUMMON_RADIUS;
    for (let tries = 0; tries < MAX_PLACEMENT_TRIES; tries++) {
      const spot = { x: x + offset(), y: y + offset() };
      if (host.hitmap.fits(spot.x, spot.y, width, height)) {
        return spot;
      }
    }
    return null;
  }

  private seesPlayer(): boolean {
    return this.self
      .look(this.self.host.view(), ENTITY_VISION)
      .some(({ type }) => type === EntityType.player);
  }

  /**
   * How many more we may raise.
   *
   * Counts by looking rather than by listening for departures, because the
   * inbox drops those when it overflows, and a zombie whose end we missed
   * would take up room forever.
   */
  private vacancies(): number {
    const view = this.self.host.view();
    for (const eid of this.brood) {
      if (!view.find(eid, this.self)) {
        this.brood.delete(eid);
      }
    }
    return MAX_BROOD - this.brood.size;
  }

  /** Says so at once, since a summoner already at rest has no other news. */
  private broadcastShaking(): void {
    const { x, y } = this.self;
    this.self.emit(
      EventType.ENTITY_UPDATE,
      entityUpdateBody({ movement: this.animation }, x, y),
    );
  }
}
