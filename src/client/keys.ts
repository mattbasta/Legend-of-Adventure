import EventTarget from "./events.ts";

const keyUpHandler = new EventTarget<Record<string, [KeyboardEvent]>>();
const keyDownHandler = new EventTarget<Record<string, [KeyboardEvent]>>();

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
});

/**
 * Lets go of the arrows, until they are pressed anew. For when it is not known
 * whether they are still down, or when going on would lead somewhere else than
 * the player meant to go.
 */
export function releaseArrows() {
  keys.leftArrow = false;
  keys.upArrow = false;
  keys.rightArrow = false;
  keys.downArrow = false;
}

export const up = keyUpHandler;
export const down = keyDownHandler;
