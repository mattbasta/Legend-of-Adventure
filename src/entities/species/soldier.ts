import { VOICES } from "../../shared/voices.ts";
import { EntityType, UNDEAD_TYPES } from "../../types.ts";
import { pickOne } from "../../util.ts";
import { GuardBehavior } from "../components/behaviors/guardBehavior.ts";
import { Hostile } from "../components/dispositions/hostile.ts";
import { SOLDIER_WEAPON } from "../constants.ts";
import { Person, type PersonTraits } from "../person.ts";
import type { EntityHost } from "../types.ts";

const THREATS = [
  "Get back here, criminal!",
  "We don't take kindly to your type around here!",
  "Get out of our town!",
] as const;

const FIRST_THREAT_MIN_MS = 4_000;
const FIRST_THREAT_SPAN_MS = 10_000;
const THREAT_MIN_MS = 3_000;
const THREAT_SPAN_MS = 5_000;

/** What a dead soldier's sword might be, from worth least to worth most. */
const SWORD_PREFIXES = ["old", "plain", "sharp", "forged"] as const;
const SWORD_MIN_LEVEL = 2;
const SWORD_LEVELS = 5;

const SOLDIER: PersonTraits = {
  health: 125,
  size: [1, 1],
  speed: 0.0075,
  proto: "avatar",
  looks: ["soldier1", "soldier2", "soldier3"].map((image) => ({
    image,
    names: "Soldier",
    voice: VOICES.soldier,
  })),
  hurtParticle: "bloodspatter",
  weapon: SOLDIER_WEAPON,
  strikeSound: "weapon_swing",
  // Not one for small talk. What it does have to say, it says below.
  phrases: [],
  // What it does about people depends on what they do: see `GuardBehavior`.
  disposition: new Hostile(new Set([EntityType.wolf, ...UNDEAD_TYPES])),
  fleesBelow: 0.25,
};

/** Keeps the peace, by going after anyone who breaks it. */
export class Soldier extends Person {
  /** Narrowed to match what `createBehavior` returns. */
  declare readonly behavior: GuardBehavior;

  override get type(): EntityType {
    return EntityType.soldier;
  }

  protected override getTraits(): PersonTraits {
    return SOLDIER;
  }

  protected override createBehavior(): GuardBehavior {
    return new GuardBehavior(this);
  }

  constructor(host: EntityHost) {
    super(host);
    this.scheduleThreat(FIRST_THREAT_MIN_MS, FIRST_THREAT_SPAN_MS);
  }

  /** Always a sword. Cubing the roll makes the better ones much rarer. */
  protected override drops(): readonly string[] {
    const rarity = this.rng.uniform() ** 3;
    const prefix = SWORD_PREFIXES[(rarity * SWORD_PREFIXES.length) | 0]!;
    const level = ((this.rng.uniform() * SWORD_LEVELS) | 0) + SWORD_MIN_LEVEL;
    return [`wsw.${prefix}.${level}`];
  }

  /**
   * The timer runs whether or not there is anyone to threaten, as it did in
   * `soldier.js`, so a chase does not open with every soldier shouting at once.
   */
  private scheduleThreat(minMs: number, spanMs: number): void {
    this.schedule(
      () => {
        if (this.behavior.current.kind === "chasing") {
          this.speech.say(pickOne<string>(THREATS, this.rng));
        }
        this.scheduleThreat(THREAT_MIN_MS, THREAT_SPAN_MS);
      },
      minMs + this.rng.uniform() * spanMs,
    );
  }
}
