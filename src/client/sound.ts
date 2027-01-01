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
import { SOUND_NAMES, type SoundName } from "./soundTable.ts";
import { loadPatches, onPatchesChanged } from "./synth/ownPatches.ts";
import { chance, render } from "./synth/render.ts";
import { Takes } from "./synth/takes.ts";

const MUSIC_VOLUME = 0.1;
const FADE_IN_SECONDS = 1;
const FADE_OUT_SECONDS = 2;

let patches = loadPatches();
const takes = new Takes<SoundName, AudioBuffer>({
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
takes.prepare(SOUND_NAMES);
onPatchesChanged((changed) => {
  patches = changed;
  takes.prepare(SOUND_NAMES);
});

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

/** Plays a sound `distance` tiles away, or right here. */
export function playSound(name: SoundName, distance = 0) {
  const volume = volumeAt(distance);
  if (volume <= 0) return;
  audio.playOnce(takes.take(name), volume);
}

audio.unlockOnGesture(() => music.update());
music.play("daylight");
