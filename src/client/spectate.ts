/**
 * The page at `/spectate/EID`, which shows what that player sees. The server
 * tells it about the player under the name "local", as it would the player's
 * own client, so all that draws the game works here as it does there. What is
 * missing is everything that takes orders: keys, inventory, and typing.
 */
import * as chatLog from "./chatLog.ts";
import * as comm from "./comm.ts";
import "./connectionStatus.ts";
import "./deaths.ts";
import "./effects.ts";
import * as entities from "./entities.ts";
import { runGame } from "./gameLoop.ts";
import * as level from "./level.ts";
import "./mute.ts";
import "./sound.ts";

runGame({
  step(ms) {
    entities.tick(ms, null);
    level.setCenterPosition();
  },
  steered: null,
});

comm.messages.on("youDied", () => {
  chatLog.showMessage("<span>The player has died.</span>");
});
