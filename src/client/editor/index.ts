/**
 * The page at `/editor/sounds`, where anybody can change how the game sounds to
 * them. Changes are remembered by the browser and take effect at once, also in a
 * game that is open in another tab. A file of them goes into the source as
 * `src/client/synth/patches.json`.
 */
import { RegionType } from "../../shared/regionType.ts";
import { type Voice, VOICES } from "../../shared/voices.ts";
import { SOUND_ARGS, type SoundArg } from "../../shared/worldSounds.ts";
import * as audio from "../audio.ts";
import { FOOTWEAR, type Footwear } from "../footsteps.ts";
import { HEARD_EFFECTS, hearingWith } from "../hearing.ts";
import { loadLetters } from "../letters.ts";
import type { Channel, Playing } from "../mixer.ts";
import { heardFrom, HERE } from "../mixing.ts";
import { PLACES } from "../places.ts";
import {
  OUR_SOUNDS,
  PRIVATE_SOUNDS,
  SOUNDS,
  SOUND_NAMES,
  type SoundName,
  STEP_SOUNDS,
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
  MAX_WORDS_LENGTH,
  type Patch,
  parsePatch,
  parsePatches,
  type Setting,
  type SettingName,
  SETTINGS,
  settingOf,
  SIGNED_TWEAKS,
  TWEAK_NAMES,
  TWEAKS,
  WAVES,
  wordsOf,
} from "../synth/patch.ts";
import { type Cause, perform } from "../synth/perform.ts";
import { render } from "../synth/render.ts";
import { type Letters, speak } from "../synth/speech.ts";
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
    [
      "level",
      "at",
      "attack",
      "hold",
      "punch",
      "decay",
      "times",
      "every",
      "uneven",
    ],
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
  name: SoundName;
}

let history = new History<State>({
  patches: loadPatches(),
  name: SOUND_NAMES[0]!,
});
let selected: SoundName = SOUND_NAMES[0]!;

const patchOf = (name: SoundName) => history.current.patches[name];
const isOwn = (name: SoundName) => isChanged(history.current.patches, name);

const tell = (text: string) => {
  status.textContent = text;
};

let letters: Letters | null = null;
void loadLetters().then((loaded) => {
  letters = loaded;
});

// ----- playing ------------------------------------------------------------

let playing: Playing | null = null;
/** Counts up, for a row that is under way to notice that it is over. */
let turn = 0;

/** Plays what `make` gives, `count` times, in place of whatever played last. */
async function playSamples(
  make: () => Float32Array<ArrayBuffer> | null,
  channel: Channel,
  count = 1,
) {
  const ours = ++turn;
  playing?.source.stop();
  playing = null;
  await audio.allowSound();
  const { isBackwards, reach } = hearing();
  for (let i = 0; i < count && ours === turn; i++) {
    const samples = make();
    if (!samples) return;
    drawWave(samples);
    const buffer = audio.toBuffer(samples);
    playing =
      channel === "ours"
        ? audio.playOnce(buffer, channel, HERE)
        : audio.playOnce(
            isBackwards ? audio.reversed(buffer) : buffer,
            channel,
            heardFrom(listening.tiles, 0, reach)!,
          );
    const seconds = samples.length / audio.SAMPLE_RATE + PAUSE;
    if (i < count - 1) {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    }
  }
}

/** Plays a sound `count` times, each a little different. */
function play(patch: Patch, count = 1) {
  const isOurs = (OUR_SOUNDS as readonly string[]).includes(selected);
  return playSamples(
    () => perform(patch, cause(), letters, audio.SAMPLE_RATE),
    isOurs ? "ours" : "sounds",
    count,
  );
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

// ----- listening ----------------------------------------------------------

const NEARLY_DEAD = "nearly dead";

/**
 * How a sound is tried out. That is no part of the sound, so it is neither saved
 * nor undone.
 */
const listening = {
  place: "",
  state: "",
  tiles: 0,
  voice: "player",
  footwear: "shoes",
  args: { weight: 0.5, force: 0.5 } satisfies Record<SoundArg, number>,
};

const isVoice = (name: string): name is keyof typeof VOICES =>
  Object.hasOwn(VOICES, name);

const isStep = (name: SoundName) =>
  (STEP_SOUNDS as readonly string[]).includes(name);

const cause = (): Cause => ({
  args: listening.args,
  tweak: isStep(selected) ? FOOTWEAR[listening.footwear as Footwear] : {},
  voice: isVoice(listening.voice) ? VOICES[listening.voice] : null,
});

/** What is said along with a sound: by the server, but for steps. */
const argsOf = (name: SoundName): readonly SoundArg[] =>
  isStep(name)
    ? ["weight"]
    : ((SOUND_ARGS as { [name in SoundName]?: readonly SoundArg[] })[name] ??
      []);

const ARGS: Record<SoundArg, { label: string; most: string; least: string }> = {
  weight: {
    label: "Weight",
    most: "Something heavy",
    least: "Something light",
  },
  force: { label: "Force", most: "A hard blow", least: "A weak one" },
};
const ARG: Omit<Setting, "label"> = {
  min: 0,
  max: 1,
  step: 0.05,
  initial: 0.5,
};

const DISTANCE: Setting = {
  label: "Sideways",
  min: -24,
  max: 24,
  step: 1,
  initial: 0,
  unit: "tiles",
};

const hearing = () =>
  listening.state === NEARLY_DEAD
    ? hearingWith(null, 1)
    : hearingWith(listening.state, 100);

function listen(change: Partial<typeof listening>) {
  Object.assign(listening, change);
  if (change.place !== undefined) {
    const kind = Object.values(RegionType).find((k) => k === change.place);
    audio.setPlace(kind ? PLACES[kind] : null);
  }
  audio.setHearing(hearing());
  if (isTalking) talk();
  else void play(patchOf(selected));
}

function choice(
  name: "place" | "state" | "voice" | "footwear",
  label: string,
  none: string | null,
  options: readonly string[],
) {
  const select = h(
    "select",
    { id: name, onchange: () => listen({ [name]: select.value }) },
    none !== null && h("option", { value: "", textContent: none }),
    ...options.map((option) => h("option", {}, option)),
  );
  select.value = listening[name];
  return h(
    "div",
    { className: "choice" },
    h("label", { htmlFor: name, textContent: label }),
    select,
  );
}

function listeningView() {
  const places = Object.values(RegionType);
  const states = [...HEARD_EFFECTS, NEARLY_DEAD];
  const hasWords = !isTalking && wordsOf(patchOf(selected)).length > 0;
  return h(
    "section",
    { className: "layer" },
    h("h3", {}, "Listening"),
    h("p", {}, "How it sounds to a player. None of this changes the sound."),
    h(
      "div",
      { className: "listening" },
      choice("place", "Where", "nowhere", places),
      choice("state", "While", "all is well", states),
      hasWords && choice("voice", "From", "nobody", Object.keys(VOICES)),
      !isTalking &&
        isStep(selected) &&
        choice("footwear", "Feet", null, Object.keys(FOOTWEAR)),
      slider("tiles", DISTANCE, listening.tiles, false, (tiles) =>
        listen({ tiles }),
      ),
      ...(isTalking ? [] : argsOf(selected)).map((arg) =>
        slider(
          arg,
          { ...ARG, label: ARGS[arg].label },
          listening.args[arg],
          false,
          (value) => listen({ args: { ...listening.args, [arg]: value } }),
        ),
      ),
    ),
  );
}

// ----- talking ------------------------------------------------------------

/** Whether the page is about the voices, rather than a sound. */
let isTalking = false;

/** What is tried out there. It is not remembered: voices come from the server. */
const talking: { text: string; who: keyof typeof VOICES; voice: Voice } = {
  text: "Where are you from, partner?",
  who: "man",
  voice: VOICES.man,
};

const VOICE_SETTINGS = {
  pitch: { ...SIGNED_TWEAKS.pitch, min: -24, max: 24, step: 0.5 },
  length: { ...SIGNED_TWEAKS.length, max: 2 },
  grit: { ...TWEAKS.grit, max: 1 },
  level: SIGNED_TWEAKS.level,
} satisfies Record<keyof Voice, Setting>;

const talk = () =>
  void playSamples(
    () => letters && speak(letters, talking.text, talking.voice),
    "voices",
  );

function talkView() {
  const who = h(
    "select",
    {
      id: "who",
      onchange: () => {
        if (!isVoice(who.value)) return;
        talking.who = who.value;
        talking.voice = VOICES[who.value];
        show();
        talk();
      },
    },
    ...Object.keys(VOICES).map((name) => h("option", {}, name)),
  );
  who.value = talking.who;
  const text = h("input", {
    id: "text",
    type: "text",
    value: talking.text,
    onchange: () => {
      talking.text = text.value;
      talk();
    },
  });
  return [
    h("h2", {}, "Voices"),
    h(
      "p",
      {},
      "How people talk, and zombies. This is only to try them out: nothing here is saved.",
    ),
    h(
      "div",
      { className: "tools" },
      button("Say it", talk, { id: "play", className: "main" }),
      h(
        "div",
        { className: "choice" },
        h("label", { htmlFor: "who", textContent: "As" }),
        who,
      ),
    ),
    h(
      "div",
      { className: "words" },
      h("label", { htmlFor: "text", textContent: "Says" }),
      text,
    ),
    waveView(),
    listeningView(),
    h(
      "section",
      { className: "layer" },
      h("h3", {}, "Voice"),
      h("p", {}, "How far it is from the voice in the recordings."),
      h(
        "div",
        { className: "groups" },
        ...Object.entries(VOICE_SETTINGS).map(([name, setting]) =>
          slider(
            `voice-${name}`,
            setting,
            talking.voice[name as keyof Voice] ?? 0,
            false,
            (value) => {
              talking.voice = { ...talking.voice, [name]: value };
              talk();
            },
          ),
        ),
      ),
    ),
  ];
}

// ----- changing -----------------------------------------------------------

function commit(patches: Patches, name: SoundName) {
  history.push({ patches, name });
  savePatches(patches);
  // Whatever was said about a file is old news now.
  tell("");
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
  isTalking = false;
  savePatches(history.current.patches);
  tell("");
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
  tell("Saved all sounds to patches.json.");
}

async function upload(file: File) {
  try {
    const loaded = parsePatches(JSON.parse(await file.text()), SOUND_NAMES);
    const names = Object.keys(loaded) as SoundName[];
    if (!names.length) throw new Error("None of its sounds are in this game");
    selected = names.includes(selected) ? selected : names[0]!;
    isTalking = false;
    commit({ ...history.current.patches, ...loaded }, selected);
    tell(
      `Loaded ${names.length} ${names.length === 1 ? "sound" : "sounds"} from ${file.name}.`,
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    tell(`Could not load ${file.name}. ${reason}.`);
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
    case "uneven":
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

const waveView = () =>
  h(
    "div",
    { className: "wave" },
    h("canvas", { id: "wave", width: 600, height: 80 }),
    h("span", { id: "length" }),
  );

/** What is said in place of the layers. Only the world has people in it. */
function wordsView(patch: Patch) {
  if ((PRIVATE_SOUNDS as readonly string[]).includes(selected)) return null;
  const { say: _, ...rest } = patch;
  const input = h("input", {
    id: "say",
    type: "text",
    maxLength: MAX_WORDS_LENGTH,
    value: patch.say ?? "",
    onchange: () => change({ ...rest, say: input.value }),
  });
  return h(
    "section",
    { className: "layer" },
    h("h3", {}, "Words"),
    h(
      "p",
      {},
      "One of these is said instead of the layers, if whoever makes the sound can talk. Put commas between them.",
    ),
    h(
      "div",
      { className: "words" },
      h("label", { htmlFor: "say", textContent: "Says" }),
      input,
    ),
  );
}

function argView(patch: Patch, arg: SoundArg) {
  const does = patch.args?.[arg];
  return h(
    "section",
    { className: "layer" },
    h("h3", {}, ARGS[arg].most),
    h("p", {}, `How different it is then. ${ARGS[arg].least} is the opposite.`),
    h(
      "div",
      { className: "groups" },
      ...TWEAK_NAMES.map((name) =>
        slider(
          `${arg}-${name}`,
          SIGNED_TWEAKS[name],
          does?.[name] ?? 0,
          false,
          (value) =>
            change({
              ...patch,
              args: { ...patch.args, [arg]: { ...does, [name]: value } },
            }),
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
    h("p", {}, SOUNDS[selected]),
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
    waveView(),
    listeningView(),
    ...layers.map(layerView),
    button(
      "Add a layer",
      () => change({ ...patch, layers: [...layers, newLayer()] }),
      {
        id: "add",
        disabled: layers.length === MAX_LAYERS,
      },
    ),
    wordsView(patch),
    ...argsOf(selected).map((arg) => argView(patch, arg)),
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
  ].filter((part) => part !== null);
}

function listView() {
  const voices = button(
    "voices",
    () => {
      isTalking = true;
      show();
      talk();
    },
    { id: "voices", title: "How people talk" },
  );
  if (isTalking) voices.setAttribute("aria-current", "true");
  const sounds = SOUND_NAMES.map((name) => {
    const isPrivate = (PRIVATE_SOUNDS as readonly string[]).includes(name);
    const entry = button(
      name,
      () => {
        selected = name;
        isTalking = false;
        show();
        void play(patchOf(name));
      },
      { id: `sound-${name}` },
    );
    if (name === selected && !isTalking)
      entry.setAttribute("aria-current", "true");
    if (isPrivate) entry.title = "Only you hear this one";
    if (isOwn(name)) entry.append(h("em", {}, "changed"));
    return h("li", {}, entry);
  });
  return [h("li", {}, voices), ...sounds];
}

/** Builds it all anew, and gives the focus back to whatever had it. */
function show() {
  const focus = document.activeElement?.id;
  list.replaceChildren(...listView());
  editor.replaceChildren(...(isTalking ? talkView() : editorView()));
  find<HTMLButtonElement>("resetAll").disabled = !SOUND_NAMES.some(isOwn);
  drawWave(
    isTalking
      ? new Float32Array(1)
      : render(patchOf(selected), {}, audio.SAMPLE_RATE),
  );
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
  tell("All sounds are the game's own again. Undo brings yours back.");
};
show();
