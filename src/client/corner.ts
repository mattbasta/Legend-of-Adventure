/**
 * The two buttons in the top right corner. What the one for the chat does is up
 * to the page: players type, and spectators only read.
 */
import { h } from "./dom.ts";
import * as panels from "./panels.ts";
import { button, icon } from "./press.ts";
import * as volume from "./volume.ts";

const scene = document.getElementById("scene") as HTMLDivElement;

export const chatButton = h(
  "button",
  { type: "button", className: "button chat-button", ariaLabel: "Chat" },
  icon("chat"),
);

const gearIcon = icon("gear");
const gear = button(gearIcon, () => panels.toggle("settings"), {
  ariaLabel: "Settings",
});

scene.append(h("div", { id: "corner" }, chatButton, gear));

function show() {
  chatButton.ariaExpanded = String(panels.isOpen("chat"));
  gear.ariaExpanded = String(panels.isOpen("settings"));
  // That there is no sound would be hard to explain otherwise.
  gearIcon.classList.toggle("gear", !volume.isMuted());
  gearIcon.classList.toggle("mute", volume.isMuted());
}
panels.on("changed", show);
volume.on("changed", show);
show();

/** For when the settings close, and take the focus of the keyboard with them. */
export const focusGear = () => gear.focus();
