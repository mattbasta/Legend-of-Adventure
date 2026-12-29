import * as comm from "./comm.ts";
import settings from "./settings.ts";

const outputCanvas = document.getElementById(
  "output_full",
) as HTMLCanvasElement;

// Effects
comm.messages.on("efx", (body) => {
  outputCanvas.style.transform = "";
  outputCanvas.style.webkitTransform = "";
  settings.effect = body;

  if (body === "flip") {
    outputCanvas.style.transform = "scale(1, -1)";
  }
});
// Clear Effects
function clearEffect() {
  settings.effect = null;
  outputCanvas.style.transform = "";
}
comm.messages.on("efc", clearEffect);
comm.connection.on("disconnected", clearEffect);
