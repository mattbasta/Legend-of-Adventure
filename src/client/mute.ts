import * as audio from "./audio.ts";
import * as chatLog from "./chatLog.ts";
import * as keys from "./keys.ts";
import * as storage from "./storage.ts";

const KEY = "muted";

let muted = storage.load(KEY) !== null;
audio.setMuted(muted);

keys.up.on("KeyM", () => {
  muted = !muted;
  audio.setMuted(muted);
  storage.save(KEY, muted ? "yes" : null);
  chatLog.showMessage(muted ? "Sound is off. M turns it on." : "Sound is on.");
});
