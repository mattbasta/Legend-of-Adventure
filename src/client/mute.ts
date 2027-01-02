import * as chatLog from "./chatLog.ts";
import * as keys from "./keys.ts";
import * as volume from "./volume.ts";

keys.up.on("KeyM", () => {
  volume.setMuted(!volume.isMuted());
  chatLog.showMessage(
    volume.isMuted() ? "Sound is off. M turns it on." : "Sound is on.",
  );
});
