import { showMessage } from "./chatLog.ts";
import * as comm from "./comm.ts";
import * as keys from "./keys.ts";
import * as level from "./level.ts";

const chatbox = document.getElementById("chatbox") as HTMLDivElement;
const textbox = document.getElementById("talkbar") as HTMLInputElement;

comm.messages.on("youDied", () => {
  showMessage("<span>You have died.</span>");
});

export function stopChat() {
  textbox.value = "";
  // Hiding it is not enough: it would go on swallowing keys until the browser
  // got around to taking the focus away.
  textbox.blur();
  textbox.style.display = "none";
  chatbox.style.bottom = "100px";
}

level.on("pause", stopChat);

export function startChat() {
  if (!comm.isConnected()) return;
  textbox.style.display = "block";
  setTimeout(function () {
    textbox.focus();
  }, 0);
  textbox.onkeydown = function (e) {
    e.stopPropagation();
    switch (e.code) {
      case "Enter": {
        const text = textbox.value;
        if (text && comm.send({ type: "chat", text })) showMessage(text);
        stopChat();
        break;
      }
      case "Escape":
        stopChat();
    }
  };
  // This stops keyup events from mucking with the game.
  textbox.onkeyup = function (e) {
    e.stopPropagation();
  };
  chatbox.style.bottom = "130px";
}

comm.ready.then(() => {
  keys.up.on("KeyT", startChat);
  keys.up.on("Escape", stopChat);
});
