import { LOCAL_EID } from "../shared/localEid.ts";
import * as chat from "./chat.ts";
import * as comm from "./comm.ts";
import * as drawing from "./drawing.ts";
import * as entities from "./entities.ts";
import * as sound from "./sound.ts";

// The same burst the server broadcasts to bystanders when a player dies.
const DEATH_MACRO = "deathflake";
const DEATH_PARTICLES = 25;

// An entity died. The `entityRemoved` that follows, for leaving the region, is
// a no-op.
comm.messages.on("entityDied", ({ origin }) => {
  const entity = entities.remove(origin);
  if (!entity) return;
  // The entity is gone, so its particles belong to the region.
  drawing.spawnMacro(entity.x, entity.y, DEATH_MACRO, DEATH_PARTICLES);
});

// The local player died. By now the server has already moved us to the spawn
// point, so the particles go on the avatar rather than where it fell.
comm.messages.on("youDied", () => {
  drawing.spawnMacro(0, 0, DEATH_MACRO, DEATH_PARTICLES, LOCAL_EID);
  sound.playSound(`hit_grunt${(Math.random() * 4) | 0}`, 0);
  chat.showMessage("<span>You have died.</span>");
});
