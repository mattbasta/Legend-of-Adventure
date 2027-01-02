/** The settings, for players and spectators alike. */
import { focusGear } from "./corner.ts";
import { h } from "./dom.ts";
import type { Part } from "./mixer.ts";
import { LOUDEST } from "./mixing.ts";
import * as panels from "./panels.ts";
import { button, iconButton } from "./press.ts";
import * as sound from "./sound.ts";
import { SOUND_NAMES } from "./soundTable.ts";
import {
  GAME_PATCHES,
  isChanged,
  type Patches,
  readFile,
} from "./synth/gamePatches.ts";
import {
  loadPatches,
  onPatchesChanged,
  savePatches,
} from "./synth/ownPatches.ts";
import * as volume from "./volume.ts";

const scene = document.getElementById("scene") as HTMLDivElement;

/** What to do for everything in the panel to show how things are. */
const refreshers: Array<() => void> = [];
const refresh = () => refreshers.forEach((show) => show());

// ----- rows ---------------------------------------------------------------

function volumeRow(name: string, part: Part) {
  const output = h("output");
  const blocks = Array.from({ length: LOUDEST }, () => h("span"));
  const turn = (by: number) => () => {
    const next = volume.getVolume(part) + by;
    if (next < 0 || next > LOUDEST) return;
    volume.setVolume(part, next);
    // There may be nothing else to hear it by.
    if (part === "sound") sound.playClick("inventory_forward");
  };
  refreshers.push(() => {
    const now = volume.getVolume(part);
    output.textContent = String(now);
    blocks.forEach((block, i) => block.classList.toggle("lit", i < now));
  });
  return h(
    "div",
    { className: "volume", role: "group", ariaLabel: name },
    h("div", { className: "named" }, h("span", {}, name), output),
    h(
      "div",
      { className: "named" },
      iconButton("minus", `${name} down`, turn(-1)),
      h("span", { className: "blocks", ariaHidden: "true" }, ...blocks),
      iconButton("plus", `${name} up`, turn(1)),
    ),
  );
}

const row = (name: string, ...buttons: HTMLButtonElement[]) =>
  h(
    "div",
    { className: "row", role: "group", ariaLabel: name },
    h("span", {}, name),
    h("span", { className: "choices" }, ...buttons),
  );

const muted = h("span");
const muteButton = button(muted, () => volume.setMuted(!volume.isMuted()), {
  className: "word",
  ariaLabel: "Mute everything",
});
refreshers.push(() => {
  muted.textContent = volume.isMuted() ? "On" : "Off";
  muteButton.ariaPressed = String(volume.isMuted());
});
volume.on("changed", refresh);

// ----- sounds of one's own ------------------------------------------------

let patches = loadPatches();
const areOwn = () => SOUND_NAMES.some((name) => isChanged(patches, name));

const picker = h("input", {
  type: "file",
  accept: ".json,application/json",
  hidden: true,
});
const ownAction = h("span");
const ownButton = button(
  ownAction,
  () => {
    if (areOwn()) use(GAME_PATCHES, "These are the game's own again.");
    else picker.click();
  },
  { className: "word wide" },
);
refreshers.push(() => {
  ownAction.textContent = areOwn() ? "Reset" : "Load";
});
onPatchesChanged((changed) => {
  patches = changed;
  refresh();
});

const told = h("p", { role: "status", className: "told" });

function use(chosen: Patches, message: string) {
  patches = chosen;
  savePatches(patches);
  sound.usePatches(patches);
  told.textContent = message;
  refresh();
}

picker.onchange = async () => {
  const [file] = picker.files ?? [];
  // Or picking the same file again would do nothing.
  picker.value = "";
  if (!file) return;
  try {
    const { patches: loaded, count } = readFile(await file.text());
    use(
      { ...patches, ...loaded },
      `Loaded ${count} ${count === 1 ? "sound" : "sounds"}.`,
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    told.textContent = `Could not load ${file.name}. ${reason}.`;
  }
};

// ----- the panel ----------------------------------------------------------

const ownRow = row("Your own sounds", ownButton);
const rows = h(
  "div",
  { className: "rows" },
  volumeRow("Sound", "sound"),
  volumeRow("Music", "music"),
  row("Mute everything", muteButton),
  ownRow,
  told,
);
const panel = h(
  "section",
  { ariaLabel: "Settings" },
  h(
    "div",
    { className: "title" },
    h("h2", {}, "Settings"),
    iconButton("close", "Close settings", () => panels.close("settings")),
  ),
  rows,
);
const holder = h("div", { id: "settings" }, panel, picker);
scene.append(holder);

/** Adds a choice that only makes sense with the touch controls. */
export function addChoice<Choice extends string>(
  name: string,
  choices: Record<Choice, string>,
  get: () => Choice,
  set: (choice: Choice) => void,
) {
  const buttons = (Object.keys(choices) as Choice[]).map((choice) => {
    const element = button(
      choices[choice],
      () => {
        set(choice);
        refresh();
      },
      { className: "word" },
    );
    refreshers.push(() => {
      element.ariaPressed = String(get() === choice);
    });
    return element;
  });
  const added = row(name, ...buttons);
  added.classList.add("for-touch");
  ownRow.before(added);
  refresh();
}

panels.on("changed", (open, before) => {
  // Whoever closes it with a key is left where they came from.
  if (before === "settings" && holder.contains(document.activeElement)) {
    focusGear();
  }
  if (open === "settings") told.textContent = "";
});
refresh();
