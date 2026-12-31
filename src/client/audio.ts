import { renderBeeps } from "./placeholder.ts";

/** A sound that is playing. */
export interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

// Decoding needs a context, and an ordinary one may not exist before the
// player has pressed something.
const decoder = new OfflineAudioContext(1, 1, 44_100);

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

const PLACEHOLDER_SAMPLE_RATE = 22_050;

/** Beeps, for a sound that has no recording; see `renderBeeps`. */
export function placeholderBuffer(notes: readonly number[]): AudioBuffer {
  const samples = renderBeeps(notes, PLACEHOLDER_SAMPLE_RATE);
  const buffer = new AudioBuffer({
    length: samples.length,
    sampleRate: PLACEHOLDER_SAMPLE_RATE,
  });
  buffer.copyToChannel(samples, 0);
  return buffer;
}

let context: AudioContext | null = null;

/**
 * Browsers allow no sound until the player has pressed or clicked something,
 * and can take it away again later, so this looks at every press.
 */
export function unlockOnGesture(onUnlock: () => void) {
  const unlock = () => {
    if (context?.state === "running") return;
    context ??= new AudioContext();
    void context.resume();
    onUnlock();
  };
  for (const type of ["keydown", "pointerdown", "click"]) {
    // Capturing, because the chat box keeps its key presses to itself.
    window.addEventListener(type, unlock, { capture: true });
  }
}

function start(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  loop: boolean,
): Voice {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(gain).connect(ctx.destination);
  source.start();
  return { source, gain };
}

/** Plays a sound once, if sound is allowed: a late one is worse than none. */
export function playOnce(buffer: AudioBuffer, volume: number) {
  if (context?.state !== "running") return;
  start(context, buffer, volume, false);
}

/** Fades a loop in. Returns null until the player has pressed something. */
export function startLoop(
  buffer: AudioBuffer,
  volume: number,
  fadeSeconds: number,
): Voice | null {
  if (!context) return null;
  const voice = start(context, buffer, 0, true);
  fade(context, voice, volume, fadeSeconds);
  return voice;
}

export function stopLoop(voice: Voice, fadeSeconds: number) {
  if (!context) return;
  fade(context, voice, 0, fadeSeconds);
  voice.source.stop(context.currentTime + fadeSeconds);
}

/** Works from whatever the volume is now, also halfway through a fade. */
function fade(
  ctx: AudioContext,
  { gain }: Voice,
  volume: number,
  seconds: number,
) {
  // An exponential approach, which is 98% there after four time constants.
  gain.gain.setTargetAtTime(volume, ctx.currentTime, seconds / 4);
}
