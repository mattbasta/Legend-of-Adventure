import type { Hearing } from "./hearing.ts";
import type { Heard } from "./mixing.ts";
import type { Bed, Echo, Place } from "./places.ts";
import { makeEcho } from "./synth/echo.ts";

/**
 * What a sound is, which decides what it goes through on its way out. What is
 * `ours` is not in the world, like a click of the inventory or our own heart.
 */
export type Channel = "sounds" | "voices" | "ambience" | "ours";

/** What the player turns up and down: music, or everything that is not. */
export type Part = "sound" | "music";

/** Something that plays, and that can be faded. */
export interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** Something that echoes, which goes on for a while after it is told to stop. */
interface Echoing {
  echo: Echo;
  stop: () => void;
}

/** How quickly things change, as the time constant of a glide, in seconds. */
const GLIDE = 0.15;
const PLACE_GLIDE = 0.4;
/** Of a bed or an echo that has to go. */
const FADE = 0.3;

const NOISE_SECONDS = 4;
/** Of the two slow waves that a bed comes and goes with, in hertz. */
const SWAYS = [0.07, 0.19];
const WOBBLE_RATE = 0.6;
const DOUBLE_DELAY = 0.024;
/** Above this, a filter is not worth having. */
const HIGHEST = 15_000;

/**
 * The browser brings the level back up by this much, in decibels, for what its
 * limiter takes away. That is (threshold - threshold / ratio) * 0.6.
 */
const LIMIT = { threshold: -3, ratio: 20 };
const LIFTED = (-LIMIT.threshold + LIMIT.threshold / LIMIT.ratio) * 0.6;
/** A panner takes 3 decibels away from what is in the middle. */
const PANNED = Math.SQRT2;

/**
 * Everything between a sound and the speakers:
 *
 *     sounds, voices, ambience ──> echo ──┐
 *     music ──> muffled by walls ─────────┴─> hearing ──┐
 *     ours ─────────────────────────────────────────────┴─> limiter ──> out
 *
 * All of it but the echoes is always there, and does nothing most of the time.
 */
export class Mixer {
  private readonly ctx: BaseAudioContext;
  private readonly channels: Record<Channel, GainNode>;
  /** Where music goes in. */
  readonly music: GainNode;

  /** Where everything in the world comes together, and goes to the ears. */
  private readonly world: GainNode;
  private placeEcho: Echoing | null = null;
  private heardEcho: Echoing | null = null;
  private bed: { level: GainNode; sources: AudioScheduledSourceNode[] } | null =
    null;
  private noise: AudioBuffer | null = null;
  private readonly walls: { low: BiquadFilterNode; level: GainNode };
  private readonly ears: ReturnType<Mixer["makeEars"]>;
  private readonly volume: GainNode;

  constructor(ctx: BaseAudioContext, isMuted: boolean) {
    this.ctx = ctx;
    this.volume = this.gain(isMuted ? 0 : 1);
    const limiter = new DynamicsCompressorNode(ctx, {
      ...LIMIT,
      knee: 0,
      attack: 0.002,
      release: 0.1,
    });
    limiter
      .connect(this.gain(10 ** (-LIFTED / 20)))
      .connect(this.volume)
      .connect(ctx.destination);

    this.ears = this.makeEars();
    this.ears.output.connect(limiter);
    this.world = this.gain(1);
    this.world.connect(this.ears.input);
    this.channels = {
      sounds: this.gain(1),
      voices: this.gain(1),
      ambience: this.gain(1),
      ours: this.gain(1),
    };
    this.channels.sounds.connect(this.world);
    this.channels.voices.connect(this.world);
    this.channels.ambience.connect(this.world);
    this.channels.ours.connect(limiter);

    this.music = this.gain(1);
    this.walls = { low: this.filter("lowpass", 20_000), level: this.gain(1) };
    this.music
      .connect(this.walls.low)
      .connect(this.walls.level)
      .connect(this.ears.music)
      .connect(this.ears.input);
  }

  /** Plays a sound once. */
  play(buffer: AudioBuffer, channel: Channel, heard: Heard): Playing {
    const source = new AudioBufferSourceNode(this.ctx, { buffer });
    const panner = new StereoPannerNode(this.ctx, { pan: heard.pan });
    const gain = this.gain(heard.volume * PANNED);
    if (heard.low < HIGHEST) {
      source.connect(this.filter("lowpass", heard.low)).connect(gain);
    } else {
      source.connect(gain);
    }
    gain.connect(panner).connect(this.channels[channel]);
    source.start();
    return { source, gain };
  }

  /** The last echo rings out, for a sound to trail off behind whoever leaves. */
  setPlace(place: Place | null): void {
    this.glide(this.walls.low.frequency, place?.music.low ?? 20_000, true);
    this.glide(this.walls.level.gain, place?.music.level ?? 1, true);
    this.placeEcho?.stop();
    this.placeEcho = this.startEcho(
      place?.echo ?? null,
      this.world,
      this.ears.input,
    );
    this.setBed(place?.bed ?? null);
  }

  setHearing(hearing: Hearing): void {
    const { ears } = this;
    this.glide(ears.low.frequency, hearing.low);
    this.glide(ears.high.frequency, hearing.high);
    this.glide(ears.bright.gain, hearing.bright);
    this.glide(ears.double.gain, hearing.double);
    this.glide(ears.level.gain, hearing.level);
    this.glide(ears.music.gain, hearing.music);
    // A delay that grows and shrinks is a pitch that goes down and up.
    const bend = 2 ** (hearing.wobble / 12) - 1;
    const depth = bend / (2 * Math.PI * WOBBLE_RATE);
    this.glide(ears.wobbleDepth.gain, depth);
    this.glide(ears.wobble.delayTime, depth * 1.1);
    // This is also called for every blow, which is no reason to start over.
    if (hearing.echo === (this.heardEcho?.echo ?? null)) return;
    this.heardEcho?.stop();
    this.heardEcho = this.startEcho(hearing.echo, ears.level, ears.output);
  }

  /** The world is gone for as long as this, and then comes back. */
  dropAway(seconds: number): void {
    const { gain } = this.ears.output;
    const { currentTime } = this.ctx;
    gain.cancelScheduledValues(currentTime);
    gain.setTargetAtTime(0, currentTime, 0.03);
    gain.setTargetAtTime(1, currentTime + seconds, 0.4);
  }

  setMuted(isMuted: boolean): void {
    this.turn(this.volume, isMuted ? 0 : 1);
  }

  /** Turns a part up or down. 1 is how loud it is made to be. */
  setVolume(part: Part, gain: number): void {
    const nodes =
      part === "music" ? [this.music] : Object.values(this.channels);
    for (const node of nodes) this.turn(node, gain);
  }

  /** Not at once, which would click. */
  private turn({ gain }: GainNode, value: number): void {
    gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
  }

  // ----- what it is made of -----------------------------------------------

  private gain = (gain: number) => new GainNode(this.ctx, { gain });

  /** Without a bump at the edge, which is what a Q of -3 decibels is. */
  private filter = (type: "lowpass" | "highpass", frequency: number) =>
    new BiquadFilterNode(this.ctx, { type, frequency, Q: -3 });

  private glide(param: AudioParam, value: number, isPlace = false): void {
    const time = isPlace ? PLACE_GLIDE : GLIDE;
    param.setTargetAtTime(value, this.ctx.currentTime, time);
  }

  private oscillator(frequency: number): OscillatorNode {
    const oscillator = new OscillatorNode(this.ctx, { frequency });
    oscillator.start();
    return oscillator;
  }

  private makeEars() {
    const { ctx } = this;
    const input = new DelayNode(ctx, { maxDelayTime: 0.1, delayTime: 0 });
    const wobbleDepth = this.gain(0);
    this.oscillator(WOBBLE_RATE).connect(wobbleDepth).connect(input.delayTime);
    const low = this.filter("lowpass", 20_000);
    const high = this.filter("highpass", 10);
    const bright = new BiquadFilterNode(ctx, {
      type: "highshelf",
      frequency: 3000,
      gain: 0,
    });
    const level = this.gain(1);
    const double = this.gain(0);
    const output = this.gain(1);
    input.connect(low).connect(high).connect(bright).connect(level);
    bright
      .connect(new DelayNode(ctx, { delayTime: DOUBLE_DELAY }))
      .connect(double)
      .connect(level);
    level.connect(output);
    return {
      input,
      wobble: input,
      wobbleDepth,
      low,
      high,
      bright,
      double,
      level,
      output,
      /** Music has one thing more of its own, before the rest. */
      music: this.gain(1),
    };
  }

  private startEcho(
    echo: Echo | null,
    from: AudioNode,
    to: AudioNode,
  ): Echoing | null {
    if (!echo) return null;
    const { ctx } = this;
    const ears = makeEcho(echo, ctx.sampleRate);
    const buffer = new AudioBuffer({
      length: ears[0].length,
      numberOfChannels: 2,
      sampleRate: ctx.sampleRate,
    });
    ears.forEach((samples, ear) => buffer.copyToChannel(samples, ear));
    const input = this.gain(echo.level);
    from.connect(input);
    input.connect(new ConvolverNode(ctx, { buffer })).connect(to);
    const stop = () => {
      input.gain.setTargetAtTime(0, ctx.currentTime, FADE / 4);
      // What is in there already takes that long to come out.
      this.later(FADE + buffer.duration, () => from.disconnect(input));
    };
    return { echo, stop };
  }

  private setBed(bed: Bed | null): void {
    const { ctx } = this;
    if (this.bed) {
      const { level, sources } = this.bed;
      level.gain.setTargetAtTime(0, ctx.currentTime, FADE);
      for (const source of sources) source.stop(ctx.currentTime + FADE * 6);
      this.bed = null;
    }
    if (!bed) return;
    const source = new AudioBufferSourceNode(ctx, {
      buffer: this.makeNoise(),
      loop: true,
    });
    source.start();
    const swaying = this.gain(1);
    const sources: AudioScheduledSourceNode[] = [source];
    for (const rate of SWAYS) {
      const wave = this.oscillator(rate);
      // Together they take it down to nothing at the most.
      wave.connect(this.gain(bed.sway / SWAYS.length)).connect(swaying.gain);
      sources.push(wave);
    }
    const level = this.gain(0);
    level.gain.setTargetAtTime(bed.level, ctx.currentTime, FADE * 2);
    source
      .connect(
        new BiquadFilterNode(ctx, {
          type: "bandpass",
          frequency: bed.pitch,
          Q: bed.closeness,
        }),
      )
      .connect(swaying)
      .connect(level)
      .connect(this.channels.ambience);
    this.bed = { level, sources };
  }

  /** There is no hearing that it repeats, as there is nothing to recognize. */
  private makeNoise(): AudioBuffer {
    if (this.noise) return this.noise;
    const { sampleRate } = this.ctx;
    const length = NOISE_SECONDS * sampleRate;
    const samples = new Float32Array(length);
    for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
    this.noise = new AudioBuffer({ length, sampleRate });
    this.noise.copyToChannel(samples, 0);
    return this.noise;
  }

  /** Nodes are let go of a while after they have gone quiet. */
  private later(seconds: number, callback: () => void): void {
    const timer = new ConstantSourceNode(this.ctx, { offset: 0 });
    timer.onended = callback;
    // It may not run otherwise, silent as it is.
    timer.connect(this.ctx.destination);
    timer.start();
    timer.stop(this.ctx.currentTime + seconds);
  }
}
