/**
 * The page at `/editor/sounds`, where anybody can change how the game sounds to
 * them. Changes are remembered by the browser and take effect at once, also in a
 * game that is open in another tab. A file of them goes into the source as
 * `src/client/synth/patches.json`.
 */
import * as audio from "../audio.ts";
import {
  PRIVATE_SOUNDS,
  SYNTHESIZED,
  SYNTHESIZED_NAMES,
  type SynthesizedSound,
} from "../soundTable.ts";
import { GAME_PATCHES, isChanged, type Patches } from "../synth/gamePatches.ts";
import {
  loadPatches,
  onPatchesChanged,
  savePatches,
} from "../synth/ownPatches.ts";
import {
  formatPatches,
  type Layer,
  MAX_LAYERS,
  type Patch,
  parsePatch,
  parsePatches,
  type Setting,
  type SettingName,
  SETTINGS,
  settingOf,
  TWEAK_NAMES,
  TWEAKS,
  WAVES,
} from "../synth/patch.ts";
import { chance, render } from "../synth/render.ts";
import { button, h } from "./dom.ts";
import { newLayer, nudge, START_NAMES, startFrom } from "./explore.ts";
import { History } from "./history.ts";
import { fromPosition, LOG_STEPS, toPosition } from "./scale.ts";

/** Between two of a row, in seconds. */
const PAUSE = 0.25;

/** The sliders of a layer, by what they are about. */
const GROUPS: ReadonlyArray<readonly [title: string, SettingName[]]> = [
  [
    "Volume",
    ["level", "at", "attack", "hold", "punch", "decay", "times", "every"],
  ],
  [
    "Pitch",
    ["pitch", "slide", "jump", "jumpAt", "wobble", "wobbleRate", "width"],
  ],
  ["Voice", ["mouth", "vowel", "vowelSlide", "throat"]],
  ["Tone", ["low", "lowSlide", "resonance", "high", "grit"]],
];

const find = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const list = find("sounds");
const editor = find("editor");
const status = find("status");

interface State {
  patches: Patches;
  /** The sound that was changed last, to go back to on an undo. */
  name: SynthesizedSound;
}

let history = new History<State>({
  patches: loadPatches(),
  name: SYNTHESIZED_NAMES[0]!,
});
let selected: SynthesizedSound = SYNTHESIZED_NAMES[0]!;

const patchOf = (name: SynthesizedSound) => history.current.patches[name];
const isOwn = (name: SynthesizedSound) =>
  isChanged(history.current.patches, name);

const say = (text: string) => {
  status.textContent = text;
};

// ----- playing ------------------------------------------------------------

let playing: audio.Voice[] = [];
/** Counts up, for a row that is under way to notice that it is over. */
let turn = 0;

/** Plays a sound `count` times, each a little different, in place of the last. */
async function play(patch: Patch, count = 1) {
  const ours = ++turn;
  for (const { source } of playing) source.stop();
  playing = [];
  await audio.allowSound();
  for (let i = 0; i < count && ours === turn; i++) {
    const samples = render(patch, chance(patch.vary), audio.SAMPLE_RATE);
    drawWave(samples);
    const voice = audio.playOnce(audio.toBuffer(samples), 1);
    if (voice) playing = [voice];
    const seconds = samples.length / audio.SAMPLE_RATE + PAUSE;
    if (i < count - 1) {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    }
  }
}

function drawWave(samples: Float32Array) {
  const canvas = find<HTMLCanvasElement>("wave");
  const { width, height } = canvas;
  const context = canvas.getContext("2d")!;
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#5d6";
  for (let x = 0; x < width; x++) {
    const from = Math.floor((x / width) * samples.length);
    const to = Math.max(((x + 1) / width) * samples.length, from + 1);
    let peak = 0;
    for (let i = from; i < to; i++) {
      peak = Math.max(peak, Math.abs(samples[i] ?? 0));
    }
    const size = Math.max(peak * height, 1);
    context.fillRect(x, (height - size) / 2, 1, size);
  }
  const seconds = (samples.length / audio.SAMPLE_RATE).toFixed(2);
  find("length").textContent = `${seconds} s`;
}

// ----- changing -----------------------------------------------------------

function commit(patches: Patches, name: SynthesizedSound) {
  history.push({ patches, name });
  savePatches(patches);
  // Whatever was said about a file is old news now.
  say("");
  show();
}

function change(patch: Patch) {
  // Leaves out whatever is at its default, for equal sounds to be equal.
  const tidy = parsePatch(patch, selected);
  commit({ ...history.current.patches, [selected]: tidy }, selected);
  void play(tidy);
}

function changeLayer(index: number, layer: Layer) {
  const { layers, ...rest } = patchOf(selected);
  change({ ...rest, layers: layers.with(index, layer) });
}

function step(direction: "undo" | "redo") {
  // An undo is of what we have now, and a redo of what we will have.
  const { name } = history.current;
  history[direction]();
  selected = direction === "undo" ? name : history.current.name;
  savePatches(history.current.patches);
  say("");
  show();
  void play(patchOf(selected));
}

onPatchesChanged((patches) => {
  history = new History<State>({ patches, name: selected });
  show();
});

// ----- files --------------------------------------------------------------

function download() {
  const text = formatPatches(history.current.patches);
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  h("a", { href: url, download: "patches.json" }).click();
  // Safari still needs it for a moment.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  say("Saved all sounds to patches.json.");
}

async function upload(file: File) {
  try {
    const loaded = parsePatches(
      JSON.parse(await file.text()),
      SYNTHESIZED_NAMES,
    );
    const names = Object.keys(loaded) as SynthesizedSound[];
    if (!names.length) throw new Error("None of its sounds are in this game");
    selected = names.includes(selected) ? selected : names[0]!;
    commit({ ...history.current.patches, ...loaded }, selected);
    say(
      `Loaded ${names.length} ${names.length === 1 ? "sound" : "sounds"} from ${file.name}.`,
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    say(`Could not load ${file.name}. ${reason}.`);
  }
}

// ----- what there is to see -----------------------------------------------

function format(value: number, { unit, step: size, names }: Setting) {
  const decimals = Math.min(String(size).split(".")[1]?.length ?? 0, 3);
  const suffix = names?.[Math.round(value)] ?? unit;
  return `${value.toFixed(decimals)}${suffix ? ` ${suffix}` : ""}`;
}

function slider(
  id: string,
  setting: Setting,
  value: number,
  disabled: boolean,
  onchange: (value: number) => void,
) {
  const output = h("output", {
    htmlFor: id,
    textContent: format(value, setting),
  } as object);
  // A plain slider knows its own limits. A logarithmic one is in positions.
  const range = setting.log
    ? { min: 0, max: LOG_STEPS, step: 1 }
    : { min: setting.min, max: setting.max, step: setting.step };
  const input = h("input", { id, type: "range", disabled });
  for (const [name, limit] of Object.entries(range)) {
    input.setAttribute(name, String(limit));
  }
  input.value = String(
    setting.log ? toPosition(setting, value) * LOG_STEPS : value,
  );
  const read = () =>
    setting.log
      ? fromPosition(setting, input.valueAsNumber / LOG_STEPS)
      : input.valueAsNumber;
  const describe = () => {
    output.textContent = format(read(), setting);
    input.setAttribute("aria-valuetext", output.textContent);
  };
  input.setAttribute("aria-valuetext", output.textContent);
  input.oninput = describe;
  input.onchange = () => onchange(read());
  return h(
    "div",
    { className: disabled ? "slider off" : "slider" },
    h("label", { htmlFor: id, textContent: setting.label }),
    input,
    output,
  );
}

/** Settings that do nothing until another one is set. */
function isIdle(layer: Layer, name: SettingName) {
  switch (name) {
    case "every":
      return settingOf(layer, "times") === 1;
    case "punch":
      return settingOf(layer, "hold") === 0;
    case "jumpAt":
      return settingOf(layer, "jump") === 0;
    case "wobbleRate":
      return settingOf(layer, "wobble") === 0;
    case "width":
      return layer.wave !== "square";
    case "vowel":
    case "vowelSlide":
    case "throat":
      return settingOf(layer, "mouth") === 0;
    default:
      return false;
  }
}

function layerView(layer: Layer, index: number) {
  const { layers, ...rest } = patchOf(selected);
  const waves = h("fieldset", { className: "waves" }, h("legend", {}, "Wave"));
  for (const wave of WAVES) {
    const id = `${index}-${wave}`;
    waves.append(
      h("input", {
        type: "radio",
        id,
        name: `wave-${index}`,
        checked: wave === layer.wave,
        onchange: () => changeLayer(index, { ...layer, wave }),
      }),
      h("label", { htmlFor: id, textContent: wave }),
    );
  }
  const name = `layer ${index + 1}`;
  return h(
    "section",
    { className: "layer" },
    h(
      "header",
      {},
      h("h3", {}, `Layer ${index + 1}`),
      button("Play only this", () => void play({ ...rest, layers: [layer] }), {
        id: `${index}-solo`,
        ariaLabel: `Play only ${name}`,
      }),
      button(
        "Copy",
        () =>
          change({ ...rest, layers: layers.toSpliced(index + 1, 0, layer) }),
        {
          id: `${index}-copy`,
          ariaLabel: `Copy ${name}`,
          disabled: layers.length === MAX_LAYERS,
        },
      ),
      button(
        "Remove",
        () => change({ ...rest, layers: layers.toSpliced(index, 1) }),
        {
          id: `${index}-remove`,
          ariaLabel: `Remove ${name}`,
          disabled: layers.length === 1,
        },
      ),
    ),
    waves,
    h(
      "div",
      { className: "groups" },
      ...GROUPS.map(([title, names]) =>
        h(
          "fieldset",
          {},
          h("legend", {}, title),
          ...names.map((setting) =>
            slider(
              `${index}-${setting}`,
              SETTINGS[setting],
              settingOf(layer, setting),
              isIdle(layer, setting),
              (value) => changeLayer(index, { ...layer, [setting]: value }),
            ),
          ),
        ),
      ),
    ),
  );
}

function editorView() {
  const patch = patchOf(selected);
  const { layers, vary } = patch;
  const starts = h(
    "select",
    {
      id: "start",
      ariaLabel: "Start over from",
      onchange: () => change(startFrom(starts.value)),
    },
    h("option", { value: "", textContent: "Start over from…" }),
    ...START_NAMES.map((name) => h("option", {}, name)),
  );
  return [
    h("h2", {}, selected),
    h("p", {}, SYNTHESIZED[selected]),
    h(
      "div",
      { className: "tools" },
      button("Play", () => void play(patch), {
        id: "play",
        className: "main",
      }),
      button("Play five", () => void play(patch, 5), { id: "five" }),
      button("Nudge", () => change(nudge(patch)), {
        id: "nudge",
        title: "Moves everything a little",
      }),
      starts,
      button("Undo", () => step("undo"), {
        id: "undo",
        disabled: !history.canUndo,
      }),
      button("Redo", () => step("redo"), {
        id: "redo",
        disabled: !history.canRedo,
      }),
      button("Back to the game's", () => change(GAME_PATCHES[selected]), {
        id: "reset",
        disabled: !isOwn(selected),
      }),
    ),
    h(
      "div",
      { className: "wave" },
      h("canvas", { id: "wave", width: 600, height: 80 }),
      h("span", { id: "length" }),
    ),
    ...layers.map(layerView),
    button(
      "Add a layer",
      () => change({ ...patch, layers: [...layers, newLayer()] }),
      {
        id: "add",
        disabled: layers.length === MAX_LAYERS,
      },
    ),
    h(
      "section",
      { className: "layer" },
      h("h3", {}, "Variation"),
      h("p", {}, "How different it may be each time, either way."),
      h(
        "div",
        { className: "groups" },
        h(
          "fieldset",
          {},
          h("legend", {}, "At most"),
          ...TWEAK_NAMES.map((name) =>
            slider(
              `vary-${name}`,
              TWEAKS[name],
              vary?.[name] ?? 0,
              false,
              (value) => change({ ...patch, vary: { ...vary, [name]: value } }),
            ),
          ),
        ),
      ),
    ),
  ];
}

function listView() {
  return SYNTHESIZED_NAMES.map((name) => {
    const isPrivate = (PRIVATE_SOUNDS as readonly string[]).includes(name);
    const entry = button(
      name,
      () => {
        selected = name;
        show();
        void play(patchOf(name));
      },
      { id: `sound-${name}` },
    );
    if (name === selected) entry.setAttribute("aria-current", "true");
    if (isPrivate) entry.title = "Only you hear this one";
    if (isOwn(name)) entry.append(h("em", {}, "changed"));
    return h("li", {}, entry);
  });
}

/** Builds it all anew, and gives the focus back to whatever had it. */
function show() {
  const focus = document.activeElement?.id;
  list.replaceChildren(...listView());
  editor.replaceChildren(...editorView());
  find<HTMLButtonElement>("resetAll").disabled = !SYNTHESIZED_NAMES.some(isOwn);
  const patch = patchOf(selected);
  drawWave(render(patch, {}, audio.SAMPLE_RATE));
  if (focus) {
    document.getElementById(focus)?.focus();
    // It may have been the last undo, or be gone along with its layer.
    if (document.activeElement?.id !== focus) find("play").focus();
  }
}

find("download").onclick = download;
const picker = find<HTMLInputElement>("file");
find("upload").onclick = () => picker.click();
picker.onchange = () => {
  const [file] = picker.files ?? [];
  if (file) void upload(file);
  // Or picking the same file again would do nothing.
  picker.value = "";
};
find("resetAll").onclick = () => {
  commit(GAME_PATCHES, selected);
  say("All sounds are the game's own again. Undo brings yours back.");
};
show();
