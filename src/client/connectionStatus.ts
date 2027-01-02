import * as comm from "./comm.ts";
import { h } from "./dom.ts";
import { button } from "./press.ts";

const game = document.getElementById("game") as HTMLDivElement;
const scene = document.getElementById("scene") as HTMLDivElement;

// Below the picture that shows whenever there is no level.
const text = h("p", { role: "status" });
const banner = h("div", { id: "status" }, text);
scene.append(banner);

// By the time there is something to say, there may be no server to get it from.
document.fonts.load('bold 24px "Pixel Operator"').catch(console.error);

const say = (what: string) => {
  text.textContent = what;
};

comm.connection.on("waiting", say);
comm.connection.on("ended", say);
comm.connection.on("connected", () => {
  say("");
  game.classList.remove("offline");
});
comm.connection.on("disconnected", () => game.classList.add("offline"));
comm.connection.on("outdated", () => {
  say("There is a new version. Please reload the page.");
  // The server is there, but nothing we say to it will do anything.
  game.classList.add("offline", "outdated");
  banner.append(
    button("Reload", () => location.reload(), { className: "gold" }),
  );
});
