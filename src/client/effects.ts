import * as comm from "./comm.ts";
import settings from "./settings.ts";
import * as sound from "./sound.ts";

const outputCanvas = document.getElementById(
  "output_full",
) as HTMLCanvasElement;

function setEffect(effect: string | null) {
  settings.effect = effect;
  outputCanvas.style.transform = effect === "flip" ? "scale(1, -1)" : "";
  sound.setEffect(effect);
}

comm.messages.on("effect", ({ effect }) => setEffect(effect));
comm.connection.on("disconnected", () => setEffect(null));
