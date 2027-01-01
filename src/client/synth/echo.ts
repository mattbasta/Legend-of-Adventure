const TAU = Math.PI * 2;

/** By how much an echo has faded when it is over: 60 decibels. */
const GONE = Math.log(1000);

/**
 * What comes back from the walls after a single click: noise that fades, and gets
 * duller as it does. It is different for each ear, which is what makes a room
 * sound wide.
 */
export function makeEcho(
  { seconds, delay, low }: { seconds: number; delay: number; low: number },
  sampleRate: number,
): [left: Float32Array<ArrayBuffer>, right: Float32Array<ArrayBuffer>] {
  const wait = Math.round(delay * sampleRate);
  const length = Math.round(seconds * sampleRate);
  const ear = () => {
    const out = new Float32Array(wait + length);
    let held = 0;
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      // Each time around the room takes away some more of what is high.
      const cutoff = low * 4 ** -progress;
      const keep = Math.exp((-TAU * cutoff) / sampleRate);
      held = held * keep + (Math.random() * 2 - 1) * (1 - keep);
      out[wait + i] = held * Math.exp(-GONE * progress);
    }
    return out;
  };
  return [ear(), ear()];
}
