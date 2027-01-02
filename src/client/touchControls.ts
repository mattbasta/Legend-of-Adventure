/**
 * What a phone or a tablet has instead of a keyboard: a stick to walk with, and
 * a button for everything else. `style.css` decides where they go, and whether
 * they are there at all.
 */
import { h } from "./dom.ts";
import { stick } from "./heading.ts";
import * as inventory from "./inventory.ts";
import { artOf, ITEM_SIZE } from "./itemArt.ts";
import * as level from "./level.ts";
import * as panels from "./panels.ts";
import { button, iconButton } from "./press.ts";
import * as settingsPanel from "./settingsPanel.ts";
import * as storage from "./storage.ts";

const game = document.getElementById("game") as HTMLDivElement;

// ----- walking ------------------------------------------------------------

/** How far from the middle of the pad a thumb still finds it. */
const PAD_REACH = 72;
/** How close to the side the stick can get, with its knob pushed to the edge. */
const STICK_MARGIN = 70;
/** From here on, where the stick was is worth showing. */
const FAR = 96;

const WALK_WITH_KEY = "walkWith";
type WalkWith = "stick" | "pad";
let walkWith: WalkWith =
  storage.load(WALK_WITH_KEY) === "pad" ? "pad" : "stick";

const knob = h("span", { className: "knob" });
const resting = h(
  "div",
  { className: "stick" },
  h("span", { className: "knob" }),
);
const held = h("div", { className: "stick", hidden: true }, knob);
const pad = h("div", { className: "pad" });
const walker = h(
  "div",
  { id: "walker", role: "img", ariaLabel: "Walking stick" },
  resting,
  held,
  pad,
);
/** All that a thumb can come down on to walk. */
const ground = h("div", { id: "ground" });

let finger: number | null = null;
/** Where on the page the middle of what the thumb holds is. */
let middle = { x: 0, y: 0 };

function showWalker() {
  const isStick = walkWith === "stick";
  const isHeld = finger !== null;
  const { x, y } = stick.knob;
  knob.style.translate = `${x}px ${y}px`;
  knob.classList.toggle("pushed", stick.frame > 0);
  pad.style.setProperty("--frame", String(stick.frame));
  pad.hidden = isStick;
  held.hidden = !(isStick && isHeld);
  resting.hidden = !isStick;
}

/** The stick comes to the thumb, and the pad stays where it is. */
function grab(e: PointerEvent) {
  if (finger !== null || e.button !== 0) return;
  const { left, top, width, height } = walker.getBoundingClientRect();
  const home = { x: left + width / 2, y: top + height / 2 };
  if (walkWith === "pad") {
    if (Math.hypot(e.clientX - home.x, e.clientY - home.y) > PAD_REACH) return;
    middle = home;
  } else {
    middle = {
      x: Math.round(Math.max(STICK_MARGIN, e.clientX)),
      y: Math.round(Math.min(home.y, e.clientY)),
    };
  }
  const away = { x: middle.x - home.x, y: middle.y - home.y };
  held.style.translate = `${away.x}px ${away.y}px`;
  // Any closer than that, they would only be in each other's way.
  const isFar = Math.hypot(away.x, away.y) >= FAR;
  resting.style.opacity = isFar ? "0.3" : "0";
  finger = e.pointerId;
  ground.setPointerCapture(finger);
  drag(e);
}

function drag(e: PointerEvent) {
  if (e.pointerId !== finger) return;
  stick.push(e.clientX - middle.x, e.clientY - middle.y);
  showWalker();
}

function lift() {
  finger = null;
  stick.release();
  resting.style.opacity = "";
  showWalker();
}
function onLift(e: PointerEvent) {
  if (e.pointerId === finger) lift();
}

ground.addEventListener("pointerdown", grab);
ground.addEventListener("pointermove", drag);
ground.addEventListener("pointerup", onLift);
ground.addEventListener("pointercancel", onLift);
ground.addEventListener("lostpointercapture", onLift);
// Or holding still would bring up a magnifying glass.
ground.addEventListener("touchstart", (e) => e.preventDefault());

// A portal lets go of the stick, which shows from here on.
level.on("unpause", showWalker);

// Nobody can see where they walk while they type, and the stick is not there.
panels.on("changed", (open) => {
  if (open === "chat") lift();
});

settingsPanel.addChoice(
  "Walk with",
  { stick: "Stick", pad: "Pad" },
  () => walkWith,
  (choice) => {
    walkWith = choice;
    storage.save(WALK_WITH_KEY, choice === "pad" ? choice : null);
    lift();
  },
);

// ----- what is in the bag -------------------------------------------------

/** The one in the hand, and then the others. */
const slots = inventory.getContents().map((_, slot) => {
  const element = button(h("span", { className: "item" }), () =>
    inventory.useSlot(slot),
  );
  element.append(
    h("span", { className: "count" }),
    h("span", { className: "level" }),
  );
  return element;
});

function showSlots() {
  inventory.getContents().forEach((code, slot) => {
    const element = slots[slot]!;
    const [item, count, strength] = [...element.children] as HTMLElement[];
    element.classList.toggle("off", !code);
    item!.hidden = !code;
    count!.textContent = "";
    strength!.textContent = "";
    if (!code) {
      element.ariaLabel = "Empty";
      return;
    }
    const art = artOf(code);
    // The sheet is drawn double.
    const [x, y] = [art.x, art.y].map((at) => (at / ITEM_SIZE) * -48);
    item!.style.backgroundPosition = `${x}px ${y}px`;
    const many = inventory.getCount(slot);
    if (many > 1) count!.textContent = String(many);
    if (art.level) strength!.textContent = art.level;
    element.ariaLabel = [
      `Use ${art.kind.toLowerCase()}`,
      art.level && `level ${art.level}`,
      many > 1 && `${many} left`,
    ]
      .filter(Boolean)
      .join(", ");
  });
}
inventory.on("changed", showSlots);

const [hand, ...others] = slots;
hand!.id = "hand";

game.append(
  h("div", { id: "deck" }),
  h(
    "div",
    { id: "controls" },
    ground,
    walker,
    h(
      "div",
      { id: "bag" },
      iconButton("left", "Previous item", () => inventory.cycle("back"), {
        className: "arrow",
      }),
      ...others,
      iconButton("right", "Next item", () => inventory.cycle("forward"), {
        className: "arrow",
      }),
    ),
    button("Drop", inventory.dropSelected, { id: "drop" }),
    hand!,
  ),
);
showWalker();
showSlots();
