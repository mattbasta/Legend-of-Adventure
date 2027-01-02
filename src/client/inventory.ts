import * as comm from "./comm.ts";
import EventTarget from "./events.ts";
import * as keys from "./keys.ts";
import * as sound from "./sound.ts";

type ItemSlot = string | null;
const slots: [ItemSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot] = [
  null,
  null,
  null,
  null,
  null,
];
const count = [0, 0, 0, 0, 0];
let selected = 0;

const events = new EventTarget<{ changed: [] }>();

comm.messages.on("inventory", (message) => {
  message.slots.forEach((slot, i) => {
    slots[i] = slot?.code ?? null;
    count[i] = slot?.count ?? 0;
  });
  events.fire("changed");
});

// The next connection comes with a new player and a new inventory.
comm.connection.on("disconnected", () => {
  slots.fill(null);
  count.fill(0);
  selected = 0;
  events.fire("changed");
});

function incrSel(incr: number) {
  // Wrap in [0, slots.length) even for negative increments.
  selected = (selected + incr + slots.length) % slots.length;
}

export function cycle(to: "forward" | "back") {
  if (!comm.send({ type: "cycle", to })) return;
  incrSel(to === "forward" ? 1 : -1);
  // With fewer than two things in it, nothing moves.
  if (slots.filter(Boolean).length > 1) sound.playClick(`inventory_${to}`);
}
keys.up.on("KeyK", () => cycle("forward"));
keys.up.on("KeyJ", () => cycle("back"));

function useSelected() {
  comm.send({ type: "use", slot: 0 });
}
keys.up.on("KeyL", useSelected);
keys.up.on("Space", useSelected);

/** Uses what is in a slot right where it is, if there is anything. */
export function useSlot(slot: number) {
  if (!slots[slot]) return;
  comm.send({ type: "use", slot });
}
slots.forEach((_, slot) => {
  // On the way down, unlike the other keys. A browser that switches tabs with
  // Ctrl or Cmd and a number lets the tab it switches to see only the release.
  keys.down.on(`Digit${slot + 1}`, (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    useSlot(slot);
  });
});

/** Drops one of what is in the hand. */
export function dropSelected() {
  comm.send({ type: "drop" });
}
keys.up.on("KeyQ", dropSelected);
keys.up.on("KeyU", dropSelected);

export const activateSelected = () => useSlot(selected);
export const getSelected = () => {
  return selected;
};
export const setSelected = (sel: number) => {
  selected = sel;
};
export const getContents = () => [...slots];
export const getCount = (i: number) => count[i]!;

export const on = events.endpoint().on;
