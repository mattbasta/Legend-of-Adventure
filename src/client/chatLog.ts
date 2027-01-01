import * as comm from "./comm.ts";

import * as entities from "./entities.ts";
import { sanitizeToFragment, spokenText } from "./sanitize.ts";
import * as sound from "./sound.ts";

const CHAT_DISTANCE = 10;

const chatbox = document.getElementById("chatbox") as HTMLDivElement;

// Chat is relayed from other players, so it is untrusted. NPC speech does
// legitimately carry a `<span class="nametag">` prefix, so the message is
// sanitized against an allowlist rather than escaped wholesale.
export function showMessage(message: string) {
  if (chatbox.childNodes.length > 10) {
    chatbox.removeChild(chatbox.childNodes[0]!);
  }
  const p = document.createElement("p");
  // Inline, so that its background is behind the text only, line by line.
  const text = document.createElement("span");
  text.className = "text";
  if (message[0] == "/") text.style.color = "#5d6";
  text.appendChild(sanitizeToFragment(message));
  p.appendChild(text);
  chatbox.appendChild(p);
}

comm.messages.on("chat", function ({ origin, x, y, text }) {
  // Ignore chat messages that come from too far away.
  const local = entities.getLocal();
  if (Math.hypot(local.x - x, local.y - y) > CHAT_DISTANCE) return;

  showMessage(text);
  // What comes from nobody is the server itself, which has no voice.
  if (origin !== null) sound.say(origin, spokenText(text), x, y);
});
