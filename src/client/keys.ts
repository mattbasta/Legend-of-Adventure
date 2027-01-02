import EventTarget from "./events.ts";

const keyUpHandler = new EventTarget<Record<string, [KeyboardEvent]>>();
const keyDownHandler = new EventTarget<Record<string, [KeyboardEvent]>>();
const events = new EventTarget<{ forgotten: [] }>();

export const keys = {
  leftArrow: false,
  upArrow: false,
  rightArrow: false,
  downArrow: false,
};

const isArrow = (code: string) =>
  /^(Arrow(Left|Up|Right|Down)|Key[WASD])$/.test(code);

/** Pressed while the game had the keyboard, and not let go of since. */
const pressed = new Set<string>();

function keypress(e: KeyboardEvent, set: boolean) {
  // A key that is held down repeats, which would undo `releaseArrows`.
  if (isArrow(e.code) && e.repeat) return;

  switch (e.code) {
    case "ArrowLeft":
    case "KeyA":
      keys.leftArrow = set;
      break;
    case "ArrowUp":
    case "KeyW":
      keys.upArrow = set;
      break;
    case "ArrowRight":
    case "KeyD":
      keys.rightArrow = set;
      break;
    case "ArrowDown":
    case "KeyS":
      keys.downArrow = set;
      break;

    default:
      if (set) {
        pressed.add(e.code);
        keyDownHandler.fire(e.code, e);
      } else if (pressed.delete(e.code)) {
        // Any other release ends a press that was not meant for the game. The
        // last letter typed into chat is often let go of after Enter.
        keyUpHandler.fire(e.code, e);
      }
  }
}
window.addEventListener("keydown", function (e) {
  keypress(e, true);
});
window.addEventListener("keyup", function (e) {
  keypress(e, false);
  // Browsers on a Mac do not tell of keys that are let go of while Cmd is down.
  if (e.key === "Meta") forgetAll();
});
// Whoever has the keyboard next is told what is let go of, and not us.
window.addEventListener("blur", forgetAll);

/** Lets go of the arrows, until they are pressed anew. */
export function releaseArrows() {
  keys.leftArrow = false;
  keys.upArrow = false;
  keys.rightArrow = false;
  keys.downArrow = false;
}

/**
 * Lets go of every key, without doing what its release would have done. For when
 * the game would not hear of that.
 */
export function forgetAll() {
  releaseArrows();
  pressed.clear();
  events.fire("forgotten");
}

export const up = keyUpHandler;
export const down = keyDownHandler;
export const on = events.endpoint().on;
