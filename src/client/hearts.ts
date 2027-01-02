import { h } from "./dom.ts";
import { heartFrames } from "./heartFrames.ts";
import * as player from "./player.ts";

/** Health, for a screen without room for the large inventory. */

const game = document.getElementById("game") as HTMLDivElement;
const scene = document.getElementById("scene") as HTMLDivElement;

const hearts = heartFrames(0).map(() => h("span"));
const row = h("div", { id: "hearts", role: "img" }, ...hearts);
scene.append(row);

function show() {
  const health = player.getHealth();
  heartFrames(health).forEach((frame, i) => {
    hearts[i]!.style.setProperty("--frame", String(frame));
    hearts[i]!.classList.toggle("empty", frame === 0);
  });
  row.ariaLabel = `Health: ${health} of 100`;
  game.classList.toggle("low-health", player.healthIsLow());
}
player.on("health", show);
show();
