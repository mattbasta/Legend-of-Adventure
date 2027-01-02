import EventTarget from "./events.ts";
import * as keys from "./keys.ts";

/** What can be open over the game. There is only room for one at a time. */
export type Panel = "chat" | "settings";

const game = document.getElementById("game") as HTMLDivElement;
const events = new EventTarget<{
  changed: [open: Panel | null, before: Panel | null];
}>();

let open: Panel | null = null;

/** Opens a panel in place of any other, or closes whatever is open. */
export function show(panel: Panel | null) {
  if (panel === open) return;
  const before = open;
  open = panel;
  // For `style.css`, which has most of the work.
  if (panel) game.setAttribute("data-open", panel);
  else game.removeAttribute("data-open");
  events.fire("changed", open, before);
}

export const isOpen = (panel: Panel) => open === panel;
export const toggle = (panel: Panel) => show(isOpen(panel) ? null : panel);

export function close(panel: Panel) {
  if (isOpen(panel)) show(null);
}

keys.up.on("Escape", () => show(null));

export const on = events.endpoint().on;
