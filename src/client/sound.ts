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
  PLACEHOLDERS,
  SOUND_NAMES,
  type SoundName,
  soundUrls,
} from "./soundTable.ts";

const MUSIC_VOLUME = 0.1;
const FADE_IN_SECONDS = 1;
const FADE_OUT_SECONDS = 2;

/** One for each variant, once they have loaded. */
const sounds = new Map<SoundName, AudioBuffer[]>();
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
    console.warn("Playing placeholders instead of sounds.", err);
    return [];
  }
}

async function load(name: SoundName, files: string[]) {
  const variants: AudioBuffer[] = [];
  for (const urls of soundUrls(name, files)) {
    try {
      variants.push(await audio.loadBuffer(urls));
    } catch (err) {
      console.warn(`Doing without a broken "${name}" sound.`, err);
    }
  }
  if (!variants.length) {
    variants.push(audio.placeholderBuffer(PLACEHOLDERS[name]));
  }
  sounds.set(name, variants);
}

void listFiles().then((files) => {
  for (const name of SOUND_NAMES) void load(name, files);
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
  const variants = sounds.get(name);
  const volume = volumeAt(distance);
  if (!variants || volume <= 0) return;
  const pick = Math.floor(Math.random() * variants.length);
  audio.playOnce(variants[pick]!, volume);
}

audio.unlockOnGesture(() => music.update());
music.play("daylight");
