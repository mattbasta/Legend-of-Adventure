import * as comm from "./comm.ts";
import settings from "./settings.ts";

const outputCanvas = document.getElementById(
  "output_full",
) as HTMLCanvasElement;

function setEffect(effect: string | null) {
  settings.effect = effect;
  outputCanvas.style.transform = effect === "flip" ? "scale(1, -1)" : "";
}

comm.messages.on("effect", ({ effect }) => setEffect(effect));
comm.connection.on("disconnected", () => setEffect(null));
