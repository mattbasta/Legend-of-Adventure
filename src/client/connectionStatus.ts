import * as comm from "./comm.ts";

// Sits below the loading spinner, which shows whenever there is no level.
const banner = document.createElement("div");
banner.setAttribute("role", "status");
Object.assign(banner.style, {
  position: "fixed",
  top: "calc(50% + 40px)",
  width: "100%",
  textAlign: "center",
  color: "#fff",
  font: '25px "VT323", Courier, monospace',
  zIndex: "7",
  pointerEvents: "none",
});
document.body.appendChild(banner);

comm.connection.on("waiting", (outage) => {
  banner.textContent = outage;
});
comm.connection.on("ended", (reason) => {
  banner.textContent = reason;
});
comm.connection.on("connected", () => {
  banner.textContent = "";
});
comm.connection.on("outdated", () => {
  banner.textContent = "There is a new version. Please reload the page.";
});
