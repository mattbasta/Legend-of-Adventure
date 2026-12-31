const NOTE_SECONDS = 0.09;
/** At either end of a note, because it would click without. */
const FADE_SECONDS = 0.008;
/** Beeps carry, so a fraction of what a recording gets. */
const VOLUME = 0.12;

/**
 * Turns notes, in hertz, into the samples of a row of beeps, where 0 is a rest.
 * They are square waves, so that nobody takes them for the real thing.
 */
export function renderBeeps(
  notes: readonly number[],
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const noteLength = Math.round(NOTE_SECONDS * sampleRate);
  const samples = new Float32Array(noteLength * notes.length);
  notes.forEach((hertz, note) => {
    if (!hertz) return;
    for (let i = 0; i < noteLength; i++) {
      const seconds = i / sampleRate;
      const toEnd = Math.min(seconds, NOTE_SECONDS - seconds);
      const envelope = Math.min(Math.max(toEnd, 0) / FADE_SECONDS, 1);
      const wave = (seconds * hertz) % 1 < 0.5 ? 1 : -1;
      samples[note * noteLength + i] = wave * envelope * VOLUME;
    }
  });
  return samples;
}
