import * as comm from "./comm.ts";
import { LOW_HEALTH } from "./constants.ts";
import EventTarget from "./events.ts";
import * as sound from "./sound.ts";

const MAX_HEALTH = 100;

const events = new EventTarget<{ health: [] }>();

let health = MAX_HEALTH;

comm.messages.on("health", function (message) {
  setHealth(Math.trunc(message.health));
});

// The next connection comes with a new player, whose health goes unsaid.
comm.connection.on("disconnected", () => setHealth(MAX_HEALTH));

function setHealth(newHealth: number) {
  health = newHealth;
  sound.setHealth(health);
  events.fire("health");
}

export const getHealth = () => health;
export const healthIsLow = () => health < LOW_HEALTH;

export const on = events.endpoint().on;
