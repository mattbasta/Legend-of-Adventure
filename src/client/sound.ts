import type { RegionType } from "../shared/regionType.ts";
import * as audio from "./audio.ts";
import * as comm from "./comm.ts";
import { LOW_HEALTH } from "./constants.ts";
import * as entities from "./entities.ts";
import { Heart } from "./heart.ts";
import { hearingWith } from "./hearing.ts";
import type { Channel } from "./mixer.ts";
import {
  Crowd,
  type Heard,
  heardFrom,
  HERE,
  type LoopName,
  LOOPS,
  loopUrls,
  LoopSwitch,
} from "./mixing.ts";
import { between, NowAndThen } from "./nowAndThen.ts";
import { type Occasion, PLACES } from "./places.ts";
import { type OurSound, SOUND_NAMES, type SoundName } from "./soundTable.ts";
import { loadPatches, onPatchesChanged } from "./synth/ownPatches.ts";
import { chance, render } from "./synth/render.ts";
import { Takes } from "./synth/takes.ts";

const MUSIC_VOLUME = 0.1;
const FADE_IN_SECONDS = 1;
const FADE_OUT_SECONDS = 2;
/** How long the world is gone for whoever dies. */
const DEATH_SECONDS = 0.8;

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

const music = new LoopSwitch<LoopName, audio.Loop>({
  start(name) {
    const buffer = loops.get(name);
    return buffer
      ? audio.startLoop(buffer, MUSIC_VOLUME, FADE_IN_SECONDS)
      : null;
  },
  stop: (loop) => audio.stopLoop(loop, FADE_OUT_SECONDS),
});

// Music that will not load is not worth stopping the game for.
for (const name of LOOPS) {
  audio.loadBuffer(loopUrls(name)).then((buffer) => {
    loops.set(name, buffer);
    music.update();
  }, console.error);
}

// ----- how the player is ---------------------------------------------------

let effect: string | null = null;
let health = LOW_HEALTH;
let hearing = hearingWith(effect, health);

function updateHearing() {
  hearing = hearingWith(effect, health);
  audio.setHearing(hearing);
}

/** What a potion does to the ears. Null is nothing. */
export function setEffect(next: string | null) {
  effect = next;
  updateHearing();
}

function schedule(callback: () => void, ms: number) {
  const timer = setTimeout(callback, ms);
  return () => clearTimeout(timer);
}

const heart = new Heart({
  beat: (volume) => play("heartbeat", "ours", { ...HERE, volume }),
  schedule,
});

/** Nobody tells a spectator, who therefore hears nothing of it. */
export function setHealth(next: number) {
  health = next;
  heart.setHealth(next);
  updateHearing();
}

/**
 * A last grunt, and then nothing for a moment. The one in the world, from the blow
 * that did it, goes with the rest.
 */
export function playDeath() {
  play("hit_grunt", "ours", HERE);
  audio.dropAway(DEATH_SECONDS);
}

// ----- where the player is -------------------------------------------------

const ambience = new NowAndThen<Occasion>({
  happen({ sound, distance }) {
    const angle = Math.random() * 2 * Math.PI;
    const tiles = between(distance);
    playFrom(
      sound,
      "ambience",
      Math.cos(angle) * tiles,
      Math.sin(angle) * tiles,
    );
  },
  schedule,
  random: Math.random,
});

let kind: RegionType | null = null;

/** From one field to the next, everything just goes on. */
function enter(next: RegionType | null) {
  if (next === kind) return;
  kind = next;
  const place = next && PLACES[next];
  audio.setPlace(place);
  ambience.start(place?.nowAndThen ?? []);
}
comm.messages.on("level", ({ level }) => enter(level.kind));
comm.connection.on("disconnected", () => enter(null));

// ----- playing -------------------------------------------------------------

const crowd = new Crowd<`${Channel} ${SoundName}`>();

function play(name: SoundName, channel: Channel, heard: Heard) {
  // A tab can be open for hours before anybody allows it to make a sound.
  if (!audio.isRunning()) return;
  if (!crowd.enter(`${channel} ${name}`, performance.now() / 1000)) return;
  const take = takes.take(name);
  const isBackwards = hearing.isBackwards && channel !== "ours";
  const source = audio.playOnce(
    isBackwards ? audio.reversed(take) : take,
    channel,
    heard,
  );
  source!.onended = () => crowd.leave();
}

/** Plays a sound from `dx` tiles to the right of the player, and `dy` down. */
function playFrom(name: SoundName, channel: Channel, dx: number, dy: number) {
  const heard = heardFrom(dx, dy, hearing.reach);
  if (heard) play(name, channel, heard);
}

comm.messages.on("sound", ({ sound, x, y }) => {
  const following = entities.getFollowing();
  playFrom(sound, "sounds", x - following.x, y - following.y);
});

/** Plays one of the player's own sounds, from where the player is. */
export const playOwn = (name: SoundName) => playFrom(name, "sounds", 0, 0);

/** Plays what is not in the world, such as a click. */
export const playClick = (name: OurSound) => play(name, "ours", HERE);

audio.unlockOnGesture(() => music.update());
music.play("daylight");
