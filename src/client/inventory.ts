import * as comm from "./comm.ts";
import * as keys from "./keys.ts";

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

comm.messages.on("inventory", (message) => {
  message.slots.forEach((slot, i) => {
    slots[i] = slot?.code ?? null;
    count[i] = slot?.count ?? 0;
  });
});

// The next connection comes with a new player and a new inventory.
comm.connection.on("disconnected", () => {
  slots.fill(null);
  count.fill(0);
  selected = 0;
});

function incrSel(incr: number) {
  // Wrap in [0, slots.length) even for negative increments.
  selected = (selected + incr + slots.length) % slots.length;
}

keys.up.on("KeyK", function () {
  if (comm.send({ type: "cycle", to: "forward" })) incrSel(1);
});
keys.up.on("KeyJ", function () {
  if (comm.send({ type: "cycle", to: "back" })) incrSel(-1);
});

function useSelected() {
  comm.send({ type: "use", slot: 0 });
}
keys.up.on("KeyL", useSelected);
keys.up.on("Space", useSelected);

/** Uses what is in a slot right where it is, if there is anything. */
function useSlot(slot: number) {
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

function dropSelected() {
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
