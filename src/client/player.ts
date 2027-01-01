import * as comm from "./comm.ts";
import { LOW_HEALTH } from "./constants.ts";
// Circular with playerStatsOverlay (it draws our health); safe because both
// modules only dereference each other inside event handlers, never at
// module-evaluation time.
import * as playerStatsOverlay from "./playerStatsOverlay.ts";
import * as sound from "./sound.ts";

const MAX_HEALTH = 100;

let health = MAX_HEALTH;
let lowHealth: ReturnType<typeof setInterval> | null = null;

comm.messages.on("health", function (message) {
  const newHealth = Math.trunc(message.health);

  if (newHealth < health) {
    sound.playOwn("hit_grunt");
  }

  setHealth(newHealth);
});

// The next connection comes with a new player, whose health goes unsaid.
comm.connection.on("disconnected", () => setHealth(MAX_HEALTH));

function setHealth(newHealth: number) {
  health = newHealth;
  sound.setHealth(health);

  if (healthIsLow()) {
    if (!lowHealth)
      lowHealth = setInterval(() => playerStatsOverlay.redraw(), 100);
  } else {
    if (lowHealth) clearInterval(lowHealth);
    lowHealth = null;
  }

  playerStatsOverlay.redraw();
}

export const getHealth = () => health;
export const healthIsLow = () => health < LOW_HEALTH;
