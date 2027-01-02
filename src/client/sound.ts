import { LOCAL_EID } from "../shared/localEid.ts";
import type { RegionType } from "../shared/regionType.ts";
import * as audio from "./audio.ts";
import * as comm from "./comm.ts";
import { LOW_HEALTH } from "./constants.ts";
import * as entities from "./entities.ts";
import { FOOTWEAR, Strides } from "./footsteps.ts";
import { Heart } from "./heart.ts";
import { hearingWith } from "./hearing.ts";
import { loadLetters } from "./letters.ts";
import type { Channel, Playing } from "./mixer.ts";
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
import type { Patches } from "./synth/gamePatches.ts";
import { loadPatches, onPatchesChanged } from "./synth/ownPatches.ts";
import { wordsOf } from "./synth/patch.ts";
import { type Cause, perform } from "./synth/perform.ts";
import { type Letters, speak } from "./synth/speech.ts";
import { Takes } from "./synth/takes.ts";
import { Turns } from "./turns.ts";

const MUSIC_VOLUME = 0.1;
const FADE_IN_SECONDS = 1;
const FADE_OUT_SECONDS = 2;
/** How long the world is gone for whoever dies. */
const DEATH_SECONDS = 0.8;
/** People talk below everything else that goes on. */
const TALK_VOLUME = 0.6;
/** How far a voice carries, as a part of how far a sound does. */
const TALK_REACH = 0.5;
/** The same for footsteps, which there are many of. */
const STEP_REACH = 0.4;
/** Of somebody who is cut off. */
const CUT_SECONDS = 0.04;

let patches = loadPatches();
/** Null until they have been decoded, or for good if they cannot be. */
let letters: Letters | null = null;
void loadLetters().then((loaded) => {
  letters = loaded;
});

const makeTake = (name: SoundName, cause: Cause = {}) =>
  audio.toBuffer(perform(patches[name], cause, letters, audio.SAMPLE_RATE));

const takes = new Takes<SoundName, AudioBuffer>({
  render: (name) => makeTake(name),
  whenIdle(callback) {
    // Safari has no requestIdleCallback.
    if ("requestIdleCallback" in window) window.requestIdleCallback(callback);
    else setTimeout(callback, 50);
  },
});
takes.prepare(SOUND_NAMES);

/** Plays these sounds from now on. */
export function usePatches(changed: Patches) {
  patches = changed;
  takes.prepare(SOUND_NAMES);
}
onPatchesChanged(usePatches);

const loops = new Map<LoopName, AudioBuffer>();

const music = new LoopSwitch<LoopName, Playing>({
  start(name) {
    const buffer = loops.get(name);
    return buffer
      ? audio.startLoop(buffer, MUSIC_VOLUME, FADE_IN_SECONDS)
      : null;
  },
  stop: (loop) => audio.stop(loop, FADE_OUT_SECONDS),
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
  turns.silenceAll();
  play("hit_grunt", "ours", HERE, {
    args: { force: 1 },
    voice: entities.voiceOf(LOCAL_EID),
  });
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
comm.messages.on("level", ({ level }) => {
  // Whoever was talking is somewhere else now.
  turns.silenceAll();
  enter(level.kind);
});
comm.connection.on("disconnected", () => enter(null));

// ----- playing -------------------------------------------------------------

const crowd = new Crowd<string>();

/** Plays samples, the way they sound to the player right now. */
function start(buffer: AudioBuffer, channel: Channel, heard: Heard) {
  const isBackwards = hearing.isBackwards && channel !== "ours";
  return audio.playOnce(
    isBackwards ? audio.reversed(buffer) : buffer,
    channel,
    heard,
  );
}

function play(
  name: SoundName,
  channel: Channel,
  heard: Heard,
  cause: Cause = {},
  /** Whoever should not be kept from making a sound by others who make the same. */
  who = "",
) {
  // A tab can be open for hours before anybody allows it to make a sound.
  if (!audio.isRunning()) return;
  if (!crowd.enter(`${channel} ${name} ${who}`, performance.now() / 1000))
    return;
  const isPlain = !cause.args && !cause.voice;
  const take = isPlain ? takes.take(name) : makeTake(name, cause);
  start(take, channel, heard)!.source.onended = () => crowd.leave();
}

/** Plays a sound from `dx` tiles to the right of the player, and `dy` down. */
function playFrom(
  name: SoundName,
  channel: Channel,
  dx: number,
  dy: number,
  cause?: Cause,
) {
  const heard = heardFrom(dx, dy, hearing.reach);
  if (heard) play(name, channel, heard, cause);
}

comm.messages.on("sound", ({ origin, sound, x, y, args }) => {
  const following = entities.getFollowing();
  const voice = wordsOf(patches[sound]).length
    ? entities.voiceOf(origin)
    : null;
  // Nobody finishes their sentence after a blow.
  if (voice) turns.silence(origin!);
  playFrom(sound, "sounds", x - following.x, y - following.y, {
    voice,
    ...(args && { args }),
  });
});

/** Plays what is not in the world, such as a click. */
export const playClick = (name: OurSound) => play(name, "ours", HERE);

// ----- walking -------------------------------------------------------------

const strides = new Strides();

/** Lets everybody who is on their way walk on for `ms`, and plays their steps. */
export function walk(ms: number) {
  const following = entities.getFollowing();
  for (const [walker, steps] of strides.tick(ms, entities.getAll())) {
    if (!kind) continue;
    const [dx, dy] = [walker.x - following.x, walker.y - following.y];
    const heard = heardFrom(dx, dy, hearing.reach * STEP_REACH);
    if (!heard) continue;
    const cause = {
      args: { weight: steps.heft },
      tweak: FOOTWEAR[steps.footwear],
    };
    // A gap in our own steps would stand out, and one in those of a crowd does not.
    const who = walker === following ? walker.eid : "";
    play(PLACES[kind].step, "sounds", heard, cause, who);
  }
}

// ----- talking -------------------------------------------------------------

const turns = new Turns<Playing>((line) => audio.stop(line, CUT_SECONDS));

/** Says what somebody has written in the chat, if they can be heard from here. */
export function say(eid: string, text: string, x: number, y: number) {
  const voice = entities.voiceOf(eid);
  if (!letters || !voice || !audio.isRunning()) return;
  const following = entities.getFollowing();
  const [dx, dy] = [x - following.x, y - following.y];
  const heard = heardFrom(dx, dy, hearing.reach * TALK_REACH);
  if (!heard) return;
  const volume = heard.volume * TALK_VOLUME;
  turns.take(eid, Math.hypot(dx, dy), () => {
    const samples = letters && speak(letters, text, voice);
    if (!samples) return null;
    const buffer = audio.toBuffer(samples);
    const line = start(buffer, "voices", { ...heard, volume });
    if (line) line.source.onended = () => turns.done(eid, line);
    return line;
  });
}

comm.messages.on("entityRemoved", ({ origin }) => turns.silence(origin));

audio.unlockOnGesture(() => music.update());
music.play("daylight");
