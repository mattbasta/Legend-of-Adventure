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

/** Of everything we render ourselves. */
export const SAMPLE_RATE = 44_100;

/** Wraps samples at SAMPLE_RATE, which can be done before sound is allowed. */
export function toBuffer(samples: Float32Array<ArrayBuffer>): AudioBuffer {
  const buffer = new AudioBuffer({
    length: samples.length,
    sampleRate: SAMPLE_RATE,
  });
  buffer.copyToChannel(samples, 0);
  return buffer;
}

let context: AudioContext | null = null;
/** What everything goes through on its way out. */
let master: GainNode | null = null;
let muted = false;

/** Allows sound, which only works while a press or a click is being handled. */
export async function allowSound(): Promise<void> {
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
  }
  await context.resume();
}

export function setMuted(isMuted: boolean) {
  muted = isMuted;
  // Not at once, which would click.
  master?.gain.setTargetAtTime(muted ? 0 : 1, context!.currentTime, 0.02);
}

/**
 * Browsers allow no sound until the player has pressed or clicked something,
 * and can take it away again later, so this looks at every press.
 */
export function unlockOnGesture(onUnlock: () => void) {
  const unlock = () => {
    if (context?.state === "running") return;
    void allowSound();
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
  source.connect(gain).connect(master!);
  source.start();
  return { source, gain };
}

/** Plays a sound once, if sound is allowed: a late one is worse than none. */
export function playOnce(buffer: AudioBuffer, volume: number): Voice | null {
  if (context?.state !== "running") return null;
  return start(context, buffer, volume, false);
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
