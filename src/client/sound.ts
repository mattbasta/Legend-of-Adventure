import * as audio from "./audio.ts";
import * as comm from "./comm.ts";
import * as entities from "./entities.ts";
import {
  type LoopName,
  LOOPS,
  loopUrls,
  LoopSwitch,
  volumeAt,
} from "./mixing.ts";
import {
  isRecorded,
  RECORDED_NAMES,
  type RecordedSound,
  type SoundName,
  soundUrls,
  SYNTHESIZED_NAMES,
  type SynthesizedSound,
} from "./soundTable.ts";
import { loadPatches, onPatchesChanged } from "./synth/ownPatches.ts";
import { chance, render } from "./synth/render.ts";
import { Takes } from "./synth/takes.ts";

const MUSIC_VOLUME = 0.1;
const FADE_IN_SECONDS = 1;
const FADE_OUT_SECONDS = 2;

let patches = loadPatches();
const takes = new Takes<SynthesizedSound, AudioBuffer>({
  render(name) {
    const patch = patches[name];
    return audio.toBuffer(render(patch, chance(patch.vary), audio.SAMPLE_RATE));
  },
  whenIdle(callback) {
    // Safari has no requestIdleCallback.
    if ("requestIdleCallback" in window) window.requestIdleCallback(callback);
    else setTimeout(callback, 50);
  },
});
takes.prepare(SYNTHESIZED_NAMES);
onPatchesChanged((changed) => {
  patches = changed;
  takes.prepare(SYNTHESIZED_NAMES);
});

/** One for each variant, once they have loaded. */
const recordings = new Map<RecordedSound, AudioBuffer[]>();
const loops = new Map<LoopName, AudioBuffer>();

const music = new LoopSwitch<LoopName, audio.Voice>({
  start(name) {
    const buffer = loops.get(name);
    return buffer
      ? audio.startLoop(buffer, MUSIC_VOLUME, FADE_IN_SECONDS)
      : null;
  },
  stop: (voice) => audio.stopLoop(voice, FADE_OUT_SECONDS),
});

/**
 * Which files there are to load. Asking for one that is missing would do no
 * harm, but the browser puts an error in the console for each.
 */
async function listFiles(): Promise<string[]> {
  try {
    const response = await fetch("/sounds.json");
    if (!response.ok) throw new Error(`/sounds.json: ${response.status}`);
    return await response.json();
  } catch (err) {
    console.warn("Doing without recorded sounds.", err);
    return [];
  }
}

async function load(name: RecordedSound, files: string[]) {
  const variants: AudioBuffer[] = [];
  for (const urls of soundUrls(name, files)) {
    try {
      variants.push(await audio.loadBuffer(urls));
    } catch (err) {
      console.warn(`Doing without a broken "${name}" sound.`, err);
    }
  }
  recordings.set(name, variants);
}

void listFiles().then((files) => {
  for (const name of RECORDED_NAMES) void load(name, files);
});
// Music that will not load is not worth stopping the game for.
for (const name of LOOPS) {
  audio.loadBuffer(loopUrls(name)).then((buffer) => {
    loops.set(name, buffer);
    music.update();
  }, console.error);
}

comm.messages.on("sound", function ({ sound, x, y }) {
  const following = entities.getFollowing();
  playSound(sound, Math.hypot(x - following.x, y - following.y));
});

function pickRecording(name: RecordedSound): AudioBuffer | undefined {
  const variants = recordings.get(name) ?? [];
  return variants[Math.floor(Math.random() * variants.length)];
}

/** Plays a sound `distance` tiles away, or right here. */
export function playSound(name: SoundName, distance = 0) {
  const volume = volumeAt(distance);
  if (volume <= 0) return;
  const buffer = isRecorded(name) ? pickRecording(name) : takes.take(name);
  if (buffer) audio.playOnce(buffer, volume);
}

audio.unlockOnGesture(() => music.update());
music.play("daylight");
