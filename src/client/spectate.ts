/**
 * The page at `/spectate/EID`, which shows what that player sees. The server
 * tells it about the player under the name "local", as it would the player's
 * own client, so all that draws the game works here as it does there. What is
 * missing is everything that takes orders: walking, inventory, and typing.
 */
import * as chatLog from "./chatLog.ts";
import * as comm from "./comm.ts";
import "./connectionStatus.ts";
import { chatButton } from "./corner.ts";
import "./deaths.ts";
import "./effects.ts";
import * as entities from "./entities.ts";
import { runGame } from "./gameLoop.ts";
import * as level from "./level.ts";
import "./mute.ts";
import * as panels from "./panels.ts";
import { onPress } from "./press.ts";
import "./settingsPanel.ts";
import "./sound.ts";

runGame({
  step(ms) {
    entities.tick(ms, null);
    level.setCenterPosition();
  },
  steered: null,
});

// Here it only shows all of the log, for there is nothing to type.
onPress(chatButton, () => panels.toggle("chat"));

comm.messages.on("youDied", () => {
  chatLog.showMessage("<span>The player has died.</span>");
});
