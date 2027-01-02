import * as audio from "./audio.ts";
import EventTarget from "./events.ts";
import type { Part } from "./mixer.ts";
import { gainAt, parseVolume } from "./mixing.ts";
import * as storage from "./storage.ts";

/** How loud the player wants things, which the browser remembers. */

const MUTED_KEY = "muted";
const KEYS: Record<Part, string> = {
  sound: "soundVolume",
  music: "musicVolume",
};

const events = new EventTarget<{ changed: [] }>();

let muted = storage.load(MUTED_KEY) !== null;
audio.setMuted(muted);

const volumes: Record<Part, number> = {
  sound: parseVolume(storage.load(KEYS.sound)),
  music: parseVolume(storage.load(KEYS.music)),
};
audio.setVolume("sound", gainAt(volumes.sound));
audio.setVolume("music", gainAt(volumes.music));

export const isMuted = () => muted;
/** From 0 to LOUDEST. */
export const getVolume = (part: Part) => volumes[part];

export function setMuted(isMuted: boolean) {
  muted = isMuted;
  audio.setMuted(muted);
  storage.save(MUTED_KEY, muted ? "yes" : null);
  events.fire("changed");
}

export function setVolume(part: Part, volume: number) {
  volumes[part] = volume;
  audio.setVolume(part, gainAt(volume));
  storage.save(KEYS[part], String(volume));
  events.fire("changed");
}

export const on = events.endpoint().on;
