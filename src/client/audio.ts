import { CLEAR, type Hearing } from "./hearing.ts";
import { type Channel, Mixer, type Part, type Playing } from "./mixer.ts";
import { HERE } from "./mixing.ts";
import type { Place } from "./places.ts";

/** Of everything we render ourselves. */
export const SAMPLE_RATE = 44_100;

// Decoding needs a context, and an ordinary one may not exist before the
// player has pressed something.
const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);

/** Loads the first of `urls` that this browser can fetch and decode. */
export async function loadBuffer(urls: string[]): Promise<AudioBuffer> {
  const errors: unknown[] = [];
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return await decoder.decodeAudioData(await response.arrayBuffer());
    } catch (err) {
      errors.push(err);
    }
  }
  throw new AggregateError(errors, `Could not load ${urls.join(" or ")}`);
}

/** Decodes a recording to samples at SAMPLE_RATE. */
export async function decode(
  file: Uint8Array<ArrayBuffer>,
): Promise<Float32Array> {
  // It takes what it is given for itself.
  const buffer = await decoder.decodeAudioData(file.slice().buffer);
  return buffer.getChannelData(0);
}

/** Wraps samples at SAMPLE_RATE, which can be done before sound is allowed. */
export function toBuffer(samples: Float32Array<ArrayBuffer>): AudioBuffer {
  const buffer = new AudioBuffer({
    length: samples.length,
    sampleRate: SAMPLE_RATE,
  });
  buffer.copyToChannel(samples, 0);
  return buffer;
}

/** The same sound from its end to its beginning. */
export const reversed = (buffer: AudioBuffer): AudioBuffer =>
  toBuffer(buffer.getChannelData(0).slice().reverse());

interface Output {
  context: AudioContext;
  mixer: Mixer;
}
let output: Output | null = null;

// What it is to be like once there is one.
let isMuted = false;
const volumes: Record<Part, number> = { sound: 1, music: 1 };
let place: Place | null = null;
let hearing: Hearing = CLEAR;

/** Allows sound, which only works while a press or a click is being handled. */
export async function allowSound(): Promise<void> {
  if (!output) {
    const context = new AudioContext();
    const mixer = new Mixer(context, isMuted);
    mixer.setVolume("sound", volumes.sound);
    mixer.setVolume("music", volumes.music);
    mixer.setPlace(place);
    mixer.setHearing(hearing);
    output = { context, mixer };
  }
  await output.context.resume();
}

/** What plays now, if sound is allowed: a late sound is worse than none. */
const running = () => (output?.context.state === "running" ? output : null);

export const isRunning = () => running() !== null;

export function setMuted(muted: boolean) {
  isMuted = muted;
  output?.mixer.setMuted(muted);
}

/** Turns a part up or down. 1 is how loud it is made to be. */
export function setVolume(part: Part, gain: number) {
  volumes[part] = gain;
  output?.mixer.setVolume(part, gain);
}

export function setPlace(next: Place | null) {
  place = next;
  output?.mixer.setPlace(next);
}

export function setHearing(next: Hearing) {
  hearing = next;
  output?.mixer.setHearing(next);
}

/** Nothing in the world can be heard for this long. */
export function dropAway(seconds: number) {
  output?.mixer.dropAway(seconds);
}

/**
 * Browsers allow no sound until the player has pressed or clicked something,
 * and can take it away again later, so this looks at every press.
 */
export function unlockOnGesture(onUnlock: () => void) {
  const unlock = () => {
    if (isRunning()) return;
    void allowSound();
    onUnlock();
  };
  // A finger counts when it is lifted, and not when it comes down.
  for (const type of ["keydown", "pointerdown", "touchend", "click"]) {
    // Capturing, because the chat box keeps its key presses to itself.
    window.addEventListener(type, unlock, { capture: true });
  }
}

/** Plays a sound once. Returns null if sound is not allowed. */
export const playOnce = (
  buffer: AudioBuffer,
  channel: Channel,
  heard = HERE,
): Playing | null => running()?.mixer.play(buffer, channel, heard) ?? null;

/** Fades a loop in. Returns null until the player has pressed something. */
export function startLoop(
  buffer: AudioBuffer,
  volume: number,
  fadeSeconds: number,
): Playing | null {
  if (!output) return null;
  const { context, mixer } = output;
  const source = new AudioBufferSourceNode(context, { buffer, loop: true });
  const gain = new GainNode(context, { gain: 0 });
  source.connect(gain).connect(mixer.music);
  source.start();
  const loop: Playing = { source, gain };
  fade(context, loop, volume, fadeSeconds);
  return loop;
}

export function stop(playing: Playing, fadeSeconds: number) {
  if (!output) return;
  const { context } = output;
  fade(context, playing, 0, fadeSeconds);
  playing.source.stop(context.currentTime + fadeSeconds);
}

/** Works from whatever the volume is now, also halfway through a fade. */
function fade(
  { currentTime }: AudioContext,
  { gain }: Playing,
  volume: number,
  seconds: number,
) {
  // An exponential approach, which is 98% there after four time constants.
  gain.gain.setTargetAtTime(volume, currentTime, seconds / 4);
}
