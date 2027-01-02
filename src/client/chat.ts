import { LOCAL_EID } from "../shared/localEid.ts";
import { showMessage } from "./chatLog.ts";
import * as comm from "./comm.ts";
import { chatButton } from "./corner.ts";
import * as entities from "./entities.ts";
import * as keys from "./keys.ts";
import * as level from "./level.ts";
import * as panels from "./panels.ts";
import { iconButton, onPress } from "./press.ts";
import * as sound from "./sound.ts";

const form = document.getElementById("talkbar") as HTMLFormElement;
const textbox = form.querySelector("input")!;

form.prepend(iconButton("close", "Close chat", () => panels.close("chat")));
form.append(iconButton("send", "Send", () => form.requestSubmit()));

comm.messages.on("youDied", () => {
  showMessage("<span>You have died.</span>");
});

/** The server tells everybody else what we say, but not us. */
function sayOwn(text: string) {
  const { x, y } = entities.getLocal();
  sound.say(LOCAL_EID, text, x, y);
}

panels.on("changed", (open, before) => {
  if (before === "chat") {
    textbox.value = "";
    // Hiding it is not enough: it would go on swallowing keys until the browser
    // got around to taking the focus away.
    textbox.blur();
  }
  if (open === "chat") {
    // The text field keeps what is let go of from here on to itself.
    keys.forgetAll();
    // At once, as a phone only brings up its keyboard while it handles a press.
    textbox.focus();
  }
});

level.on("pause", () => panels.close("chat"));

function startChat() {
  if (comm.isConnected()) panels.show("chat");
}
onPress(chatButton, startChat);
keys.up.on("KeyT", startChat);

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = textbox.value;
  if (text && comm.send({ type: "chat", text })) {
    showMessage(text);
    if (!text.startsWith("/")) sayOwn(text);
  }
  panels.close("chat");
});

textbox.addEventListener("keydown", (e) => {
  if (e.code === "Escape") panels.close("chat");
});
// This stops key events from mucking with the game.
for (const type of ["keydown", "keyup"] as const) {
  textbox.addEventListener(type, (e) => e.stopPropagation());
}
