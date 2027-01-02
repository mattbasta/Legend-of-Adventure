import * as comm from "./comm.ts";

import * as entities from "./entities.ts";
import { sanitizeToFragment, spokenText } from "./sanitize.ts";
import * as sound from "./sound.ts";

const CHAT_DISTANCE = 10;

/** How many messages there are at most. */
const MOST_MESSAGES = 10;
/** How much can be seen of the oldest of that many. */
const LEAST_OPACITY = 0.25;

const messages = document.getElementById("messages") as HTMLDivElement;

// Chat is relayed from other players, so it is untrusted. NPC speech does
// legitimately carry a `<span class="nametag">` prefix, so the message is
// sanitized against an allowlist rather than escaped wholesale.
export function showMessage(message: string) {
  while (messages.childElementCount >= MOST_MESSAGES) {
    messages.firstElementChild!.remove();
  }
  const p = document.createElement("p");
  // Inline, so that its background is behind the text only, line by line.
  const text = document.createElement("span");
  text.className = "text";
  if (message[0] == "/") text.style.color = "#5d6";
  text.appendChild(sanitizeToFragment(message));
  p.appendChild(text);
  messages.appendChild(p);
  dim();
}

/**
 * Each place in the log has a most that it shows, from all of it for the newest
 * message. How a message fades from there by its age is up to `style.css`.
 */
function dim() {
  const all = [...messages.children] as HTMLElement[];
  all.forEach((p, i) => {
    const back = all.length - 1 - i;
    const opacity = 1 - ((1 - LEAST_OPACITY) * back) / (MOST_MESSAGES - 1);
    p.style.opacity = String(opacity);
  });
}

comm.messages.on("chat", function ({ origin, x, y, text }) {
  // Ignore chat messages that come from too far away.
  const local = entities.getLocal();
  if (Math.hypot(local.x - x, local.y - y) > CHAT_DISTANCE) return;

  showMessage(text);
  // What comes from nobody is the server itself, which has no voice.
  if (origin !== null) sound.say(origin, spokenText(text), x, y);
});
