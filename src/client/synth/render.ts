import {
  type Layer,
  type Patch,
  SETTINGS,
  settingOf,
  type Tweak,
  TWEAK_NAMES,
} from "./patch.ts";

const TAU = Math.PI * 2;

/** However long a sound claims to be. */
const MAX_SECONDS = 5;
/** So that a sound that is cut off there does not click. */
const CUT_SECONDS = 0.01;
/** Samples between two looks at where a sliding filter has got to. */
const FILTER_STEP = 16;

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

/** Adds a layer to `out`, from sample `start`, once. */
function addLayer(out: Float32Array, start: number, layer: Prepared) {
  const { wave, attack, hold, decay, length, damping, high, grit } = layer;
  const end = Math.min(length, out.length - start);
  const slide = semitones(layer.slide / length);
  const top = hold ? 1 + layer.punch : 1;
  let turn = layer.pitch;
  let phase = 0;
  let held = noise();
  // A state variable filter, which stays stable whatever it is set to.
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  let band = 0;
  let low = 0;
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

    if (layer.low !== null) {
      if (i % FILTER_STEP === 0) {
        const cutoff = layer.low * octaves((layer.lowSlide * i) / length);
        const g = Math.tan(Math.PI * Math.min(Math.max(cutoff, 0.0005), 0.45));
        a1 = 1 / (1 + g * (g + damping));
        a2 = g * a1;
        a3 = g * a2;
      }
      const rest = sample - low;
      const newBand = a1 * band + a2 * rest;
      const newLow = low + a2 * band + a3 * rest;
      band = 2 * newBand - band;
      low = 2 * newLow - low;
      sample = newLow;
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
 * Makes the samples of a sound, with nothing beyond -1 to 1. Noise is different
 * every time; `tweak` is for everything else that is to be.
 */
export function render(
  patch: Patch,
  tweak: Tweak,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const layers = patch.layers.map((layer) => prepare(layer, tweak, sampleRate));
  const wanted = Math.max(
    ...layers.map(
      ({ start, times, every, length }) => start + (times - 1) * every + length,
    ),
  );
  const out = new Float32Array(Math.min(wanted, MAX_SECONDS * sampleRate));
  for (const layer of layers) {
    for (let time = 0; time < layer.times; time++) {
      const start = layer.start + time * layer.every;
      if (start < out.length) addLayer(out, start, layer);
    }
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
