import * as audio from "./audio.ts";
import * as comm from "./comm.ts";
import * as entities from "./entities.ts";
import {
  type LoopName,
  LOOPS,
  loopUrls,
  LoopSwitch,
  SOUNDS,
  soundUrls,
  volumeAt,
} from "./mixing.ts";

const MUSIC_VOLUME = 0.1;
const FADE_IN_SECONDS = 1;
const FADE_OUT_SECONDS = 2;

const sounds = new Map<string, AudioBuffer>();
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

// A sound that will not load is not worth stopping the game for.
for (const name of SOUNDS) {
  audio
    .loadBuffer(soundUrls(name))
    .then((buffer) => sounds.set(name, buffer), console.error);
}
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

/** Plays a sound `distance` tiles away. */
export function playSound(name: string, distance: number) {
  const buffer = sounds.get(name);
  const volume = volumeAt(distance);
  if (buffer && volume > 0) audio.playOnce(buffer, volume);
}

audio.unlockOnGesture(() => music.update());
music.play("daylight");
