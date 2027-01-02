/**
 * Keeps the game on the part of the window that can be seen. On a phone that is
 * not all of it: Safari leaves the page as it is when the keyboard comes up, and
 * lays the keyboard over it.
 */
const game = document.getElementById("game") as HTMLDivElement;
const visible = window.visualViewport;

/** The bars of a browser come and go as well, but are not as tall as this. */
const KEYBOARD_HEIGHT = 120;

const listeners: Array<() => void> = [];

function fit() {
  // Safari scrolls to the field that is typed in, and then is a little off with
  // what can be seen. The field comes to where it can be seen by itself.
  if (window.scrollY) window.scrollTo(0, 0);
  // Of what is zoomed in on, only a part can be seen, which is the point of it.
  if (visible && Math.abs(visible.scale - 1) < 0.01) {
    game.style.top = `${visible.offsetTop}px`;
    game.style.height = `${visible.height}px`;
    const covered = window.innerHeight - visible.height;
    game.classList.toggle("keyboard", covered > KEYBOARD_HEIGHT);
  }
  for (const listener of listeners) listener();
}

window.addEventListener("resize", fit);
visible?.addEventListener("resize", fit);
visible?.addEventListener("scroll", fit);
fit();

/** Calls back whenever the game may have got another size. */
export const onFit = (listener: () => void) => void listeners.push(listener);
