import { h } from "./dom.ts";

/** How far a finger may slide off a button that it still presses. */
const SLACK = 12;
/** How long after a press the browser may still come with a click for it. */
const CLICK_DELAY_MS = 500;

/**
 * Calls `act` when `button` is pressed and let go of. Sliding off it first
 * cancels that.
 *
 * A `click` is no good for this: there is none for a second finger while the
 * first is down, and one thumb walks while the other fights.
 */
export function onPress(button: HTMLButtonElement, act: () => void) {
  let finger: number | null = null;
  let pressedAt = -Infinity;

  const light = (isLit: boolean) => button.classList.toggle("pressed", isLit);
  function isOver({ clientX, clientY }: PointerEvent) {
    const { left, right, top, bottom } = button.getBoundingClientRect();
    return (
      clientX >= left - SLACK &&
      clientX <= right + SLACK &&
      clientY >= top - SLACK &&
      clientY <= bottom + SLACK
    );
  }
  function forget() {
    finger = null;
    light(false);
  }

  button.addEventListener("pointerdown", (e) => {
    if (finger !== null || e.button !== 0) return;
    finger = e.pointerId;
    button.setPointerCapture(finger);
    light(true);
  });
  button.addEventListener("pointermove", (e) => {
    if (e.pointerId === finger) light(isOver(e));
  });
  button.addEventListener("pointerup", (e) => {
    if (e.pointerId !== finger) return;
    forget();
    pressedAt = e.timeStamp;
    if (isOver(e)) act();
  });
  button.addEventListener("lostpointercapture", (e) => {
    if (e.pointerId === finger) forget();
  });

  // From a keyboard or a screen reader, which have no pointer to press with.
  button.addEventListener("click", (e) => {
    if (e.timeStamp - pressedAt > CLICK_DELAY_MS) act();
  });
  // Neither takes the keyboard away from the chat, nor clicks on what has come
  // to be under the finger.
  button.addEventListener("mousedown", (e) => e.preventDefault());
  button.addEventListener("touchend", (e) => {
    if (e.cancelable) e.preventDefault();
  });
  button.addEventListener("contextmenu", (e) => e.preventDefault());

  // With a button in focus these press it, and do nothing in the game.
  for (const type of ["keydown", "keyup"] as const) {
    button.addEventListener(type, (e) => {
      if (e.code === "Space" || e.code === "Enter") e.stopPropagation();
    });
  }
}

/** The pictures in `icons.png`, by the names they have in `style.css`. */
export type Icon =
  | "gear"
  | "mute"
  | "chat"
  | "left"
  | "right"
  | "close"
  | "send"
  | "plus"
  | "minus";

export const icon = (name: Icon) => h("span", { className: `icon ${name}` });

/** A button in a frame. It says what it does in words, or `label` does. */
export function button(
  content: Node | string,
  act: () => void,
  props: Partial<HTMLButtonElement> = {},
): HTMLButtonElement {
  const { className = "", ...rest } = props;
  const element = h(
    "button",
    { type: "button", className: `button ${className}`, ...rest },
    typeof content === "string" ? h("span", {}, content) : content,
  );
  onPress(element, act);
  return element;
}

export const iconButton = (
  name: Icon,
  label: string,
  act: () => void,
  props: Partial<HTMLButtonElement> = {},
) => button(icon(name), act, { ariaLabel: label, ...props });
