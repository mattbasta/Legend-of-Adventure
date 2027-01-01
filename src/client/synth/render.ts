import {
  type Layer,
  type Patch,
  SETTINGS,
  settingOf,
  type Tweak,
  TWEAK_NAMES,
  VOWELS,
} from "./patch.ts";

const TAU = Math.PI * 2;

/** However long a sound claims to be. */
const MAX_SECONDS = 5;
/** So that a sound that is cut off there does not click. */
const CUT_SECONDS = 0.01;
/** Samples between two looks at where a sliding filter has got to. */
const FILTER_STEP = 16;

/**
 * What tells one vowel from another: the three pitches at which a mouth of that
 * shape resonates, in hertz. These are the averages for men that Peterson and
 * Barney measured in 1952.
 */
const FORMANTS: Record<
  (typeof VOWELS)[number],
  readonly [first: number, second: number, third: number]
> = {
  oo: [300, 870, 2240],
  oh: [570, 840, 2410],
  ah: [730, 1090, 2440],
  eh: [530, 1840, 2480],
  ee: [270, 2290, 3010],
};
/**
 * How wide each of the three is, in hertz, and how loud. They take turns in sign,
 * or they would cancel each other out in between.
 */
const FORMANT_SHAPES = [
  { width: 90, level: 2.2 },
  { width: 120, level: -1.5 },
  { width: 180, level: 0.8 },
];

/** Somewhere within how far a patch may vary, and different each time. */
export function chance(vary: Tweak = {}): Tweak {
  const tweak: Tweak = {};
  for (const name of TWEAK_NAMES) {
    const most = vary[name];
    if (most) tweak[name] = (Math.random() * 2 - 1) * most;
  }
  return tweak;
}

const octaves = (n: number) => 2 ** n;
const semitones = (n: number) => 2 ** (n / 12);

/** One of the three pitches of a vowel, or of something between two of them. */
function formant(vowel: number, which: number): number {
  const at = Math.min(Math.max(vowel, 0), VOWELS.length - 1);
  const before = Math.min(Math.floor(at), VOWELS.length - 2);
  const from = FORMANTS[VOWELS[before]!][which]!;
  const to = FORMANTS[VOWELS[before + 1]!][which]!;
  return from * (to / from) ** (at - before);
}

/** A state variable filter, which stays stable whatever it is set to. */
class Filter {
  /** What is below the cutoff. */
  low = 0;
  /** What is around it: the less damping, the more and the narrower. */
  band = 0;
  private lowState = 0;
  private bandState = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;

  /** Takes the cutoff in turns per sample. */
  tune(cutoff: number, damping: number): void {
    const g = Math.tan(Math.PI * Math.min(Math.max(cutoff, 0.0005), 0.45));
    this.a1 = 1 / (1 + g * (g + damping));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  run(sample: number): void {
    const rest = sample - this.lowState;
    this.band = this.a1 * this.bandState + this.a2 * rest;
    this.low = this.lowState + this.a2 * this.bandState + this.a3 * rest;
    this.bandState = 2 * this.band - this.bandState;
    this.lowState = 2 * this.low - this.lowState;
  }
}

/** Three filters side by side, which let through what makes up a vowel. */
class Mouth {
  private readonly formants = FORMANT_SHAPES.map(({ width, level }) => ({
    filter: new Filter(),
    width,
    level,
    gain: 0,
  }));

  /** `size` is in turns per sample for each hertz of the vowels. */
  shape(vowel: number, size: number): void {
    this.formants.forEach((each, i) => {
      const pitch = formant(vowel, i);
      const damping = each.width / pitch;
      each.filter.tune(pitch * size, damping);
      each.gain = each.level * damping;
    });
  }

  run(sample: number): number {
    let sum = 0;
    for (const { filter, gain } of this.formants) {
      filter.run(sample);
      sum += filter.band * gain;
    }
    return sum;
  }
}

/** The numbers of a layer once a tweak has been at them, in samples. */
function prepare(layer: Layer, tweak: Tweak, sampleRate: number) {
  const get = (name: Parameters<typeof settingOf>[1]) => settingOf(layer, name);
  const stretch = Math.max(1 + (tweak.length ?? 0), 0.1) * sampleRate;
  const bright = octaves(tweak.bright ?? 0);
  const low = get("low");
  const high = get("high");
  const isLowOff =
    low >= SETTINGS.low.max && !get("lowSlide") && !get("resonance");

  const attack = Math.max(get("attack") * stretch, 1);
  const hold = get("hold") * stretch;
  const decay = get("decay") * stretch;
  return {
    wave: layer.wave,
    start: Math.round(get("at") * stretch),
    every: Math.round(get("every") * stretch),
    times: Math.round(get("times")),
    uneven: get("uneven"),
    length: Math.ceil(attack + hold + decay),
    attack,
    hold,
    decay,
    level: get("level") * 10 ** ((tweak.level ?? 0) / 20),
    punch: get("punch"),
    /** In turns per sample. */
    pitch: (get("pitch") * semitones(tweak.pitch ?? 0)) / sampleRate,
    slide: get("slide"),
    jump: semitones(get("jump")),
    jumpAt: get("jump") ? get("jumpAt") * stretch : Infinity,
    wobble: get("wobble") / 12,
    wobbleTurn: (TAU * get("wobbleRate")) / sampleRate,
    width: get("width"),
    mouth: get("mouth"),
    vowel: get("vowel"),
    vowelSlide: get("vowelSlide"),
    mouthSize: bright / get("throat") / sampleRate,
    low: isLowOff ? null : (low * bright) / sampleRate,
    lowSlide: get("lowSlide"),
    damping: 2 - 2 * get("resonance"),
    high:
      high <= SETTINGS.high.min
        ? null
        : Math.exp((-TAU * high * bright) / sampleRate),
    grit: Math.min(Math.max(get("grit") + (tweak.grit ?? 0), 0), 1),
  };
}
type Prepared = ReturnType<typeof prepare>;

const noise = () => Math.random() * 2 - 1;

/** When a layer sounds, in samples, and how many times higher than it says. */
function repeats({ start, every, times, uneven }: Prepared) {
  return Array.from({ length: times }, (_, i) => ({
    start: Math.round(start + (i + Math.random() * uneven) * every),
    higher: octaves(noise() * uneven),
  }));
}

/** Adds a layer to `out`, from sample `start`, once. */
function addLayer(
  out: Float32Array,
  start: number,
  higher: number,
  layer: Prepared,
) {
  const { wave, attack, hold, decay, length, high, grit } = layer;
  const end = Math.min(length, out.length - start);
  const slide = semitones(layer.slide / length);
  const top = hold ? 1 + layer.punch : 1;
  let turn = layer.pitch * higher;
  let phase = 0;
  let held = noise();
  const mouth = layer.mouth ? new Mouth() : null;
  const low = layer.low === null ? null : new Filter();
  let highIn = 0;
  let highOut = 0;

  for (let i = 0; i < end; i++) {
    turn *= slide;
    if (i >= layer.jumpAt && i - 1 < layer.jumpAt) turn *= layer.jump;
    phase += layer.wobble
      ? turn * octaves(layer.wobble * Math.sin(layer.wobbleTurn * i))
      : turn;
    if (phase >= 1) {
      phase -= Math.floor(phase);
      held = noise();
    }

    let sample: number;
    switch (wave) {
      case "sine":
        sample = Math.sin(TAU * phase);
        break;
      case "triangle":
        sample = 4 * Math.abs(phase - 0.5) - 1;
        break;
      case "square":
        sample = phase < layer.width ? 1 : -1;
        break;
      case "saw":
        sample = 2 * phase - 1;
        break;
      case "noise":
        sample = held;
    }
    if (grit) sample += (noise() - sample) * grit;

    if (i % FILTER_STEP === 0) {
      const progress = i / length;
      mouth?.shape(layer.vowel + layer.vowelSlide * progress, layer.mouthSize);
      low?.tune(layer.low! * octaves(layer.lowSlide * progress), layer.damping);
    }
    if (mouth) sample += (mouth.run(sample) - sample) * layer.mouth;
    if (low) {
      low.run(sample);
      sample = low.low;
    }
    if (high !== null) {
      highOut = high * (highOut + sample - highIn);
      highIn = sample;
      sample = highOut;
    }

    let volume: number;
    if (i < attack) {
      volume = (top * i) / attack;
    } else if (i < attack + hold) {
      volume = top + ((1 - top) * (i - attack)) / hold;
    } else {
      volume = Math.max(1 - (i - attack - hold) / decay, 0) ** 2;
    }
    out[start + i]! += sample * volume * layer.level;
  }
}

/**
 * Makes the samples of a sound, with nothing beyond -1 to 1. Noise and uneven
 * repeats are different every time; `tweak` is for everything else that is to be.
 */
export function render(
  patch: Patch,
  tweak: Tweak,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const parts = patch.layers.flatMap((each) => {
    const layer = prepare(each, tweak, sampleRate);
    return repeats(layer).map((repeat) => ({ ...repeat, layer }));
  });
  const wanted = Math.max(
    ...parts.map(({ start, layer }) => start + layer.length),
  );
  const out = new Float32Array(Math.min(wanted, MAX_SECONDS * sampleRate));
  for (const { start, higher, layer } of parts) {
    if (start < out.length) addLayer(out, start, higher, layer);
  }

  if (out.length < wanted) {
    const cut = CUT_SECONDS * sampleRate;
    for (let i = 1; i <= cut; i++) out[out.length - i]! *= (i - 1) / cut;
  }
  let peak = 0;
  for (const sample of out) peak = Math.max(peak, Math.abs(sample));
  if (peak > 1) {
    for (let i = 0; i < out.length; i++) out[i]! /= peak;
  }
  return out;
}
