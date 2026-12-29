import * as canvases from "./canvases.ts";
import { fitCanvas } from "./canvasSize.ts";
import * as comm from "./comm.ts";
import * as entities from "./entities.ts";
import { FixedStep } from "./fixedStep.ts";
import * as images from "./images.ts";
import * as level from "./level.ts";
import * as particles from "./particles.ts";
import settings from "./settings.ts";

const drawnTileSize = settings.tilesize;
const terrainChunkSize = settings.terrainChunkSize;
const tilesPerRow = settings.tilesPerRow;

let lastDraw = performance.now();
let state: [number, number, number, number, number, number, number, number] = [
  0, 0, 0, 0, 0, 0, 0, 0,
];

let terrainBuffers: Array<Array<HTMLCanvasElement>> = [];

const activeParticles: Array<particles.Particle> = [];

// Region particles have always moved once per frame, and look right at 60.
const PARTICLE_STEP_MS = 1000 / 60;
const particleClock = new FixedStep(
  PARTICLE_STEP_MS,
  settings.maxCatchUpMs,
  performance.now(),
);

// Particles
comm.messages.on("par", function (body) {
  body.split("\n").forEach(function (particle) {
    if (!particle) {
      return;
    }
    const data = particle.split(" ");
    const parInst = new particles.RawParticle(
      parseFloat(data[4]!),
      parseFloat(data[3]!),
      data[2]!, // Color is not an integer
    );
    parInst.setPosition(
      parseFloat(data[0]!) * drawnTileSize,
      parseFloat(data[1]!) * drawnTileSize,
    );
    // if (data[5]) {
    //   parInst.init(data[5]);
    // }
    if (data[6]) {
      entities.addParticle(data[6], parInst);
    } else {
      activeParticles.push(parInst);
    }
  });
});

// Particle macros
comm.messages.on("pma", function (body) {
  body.split("\n").forEach(function (particle) {
    if (!particle) {
      return;
    }
    const data = particle.split(" ");
    spawnMacro(
      parseFloat(data[0]!),
      parseFloat(data[1]!),
      data[2]!,
      parseFloat(data[3]!),
      data[4],
    );
  });
});

/**
 * Spawns `count` particles of a macro. The position is in tiles, relative to
 * the entity `eid` if there is one and to the region otherwise.
 */
export function spawnMacro(
  x: number,
  y: number,
  macro: string,
  count: number,
  eid?: string,
) {
  for (let i = 0; i < count; i++) {
    const particle = particles.macro(macro);
    particle.setPosition(x * drawnTileSize, y * drawnTileSize);
    if (eid) {
      entities.addParticle(eid, particle);
    } else {
      activeParticles.push(particle);
    }
  }
}

/*
    State is in the following form:
    0. X coord of the left edge of where the level starts to draw
    1. Y coord of the top edge of where the level starts to draw
    2. Width of the drawing surface
    3. Height of the drawing surface
    4. The X coord in the layer canvases to clip from
    5. The Y coord in the layer canvases to clip from
    6. The width of the rectangle to clip from the layer canvases
    7. The height of the rectangle to clip from the layer canvases
    */

/**
 * Paints the whole scene. Nothing else may clear or resize the canvas while
 * there is a level to see: the browser could show it before the next frame.
 */
export function draw(now: number) {
  if (!terrainBuffers.length || !terrainBuffers[0]!.length) return;

  const output = canvases.getContext("output");
  const { width, height } = level.getWindowSize();
  fitCanvas(output.canvas, width, height);
  // The terrain does not cover a window that is larger than the level.
  output.clearRect(0, 0, width, height);

  if (state) {
    if (settings.effect === "drained") {
      output.globalCompositeOperation = "luminosity";
      output.fillStyle = "white";
      output.fillRect(state[4], state[5], state[2], state[3]);
    } else {
      output.globalCompositeOperation = "source-over";
    }

    // Draw the terrain
    let topmostTB = Math.floor(state[1] / drawnTileSize / terrainChunkSize);
    let leftmostTB = Math.floor(state[0] / drawnTileSize / terrainChunkSize);
    let bottommostTB = Math.ceil(
      (state[1] + state[3]) / drawnTileSize / terrainChunkSize,
    );
    let rightmostTB = Math.ceil(
      (state[0] + state[2]) / drawnTileSize / terrainChunkSize,
    );

    topmostTB = Math.max(Math.min(topmostTB, terrainBuffers.length - 1), 0);
    leftmostTB = Math.max(
      Math.min(leftmostTB, terrainBuffers[0]!.length - 1),
      0,
    );
    bottommostTB = Math.max(
      Math.min(bottommostTB, terrainBuffers.length - 1),
      0,
    );
    rightmostTB = Math.max(
      Math.min(rightmostTB, terrainBuffers[0]!.length - 1),
      0,
    );

    for (let i = topmostTB; i <= bottommostTB; i++) {
      for (let j = leftmostTB; j <= rightmostTB; j++) {
        const terrainBuffer = terrainBuffers[i]![j]!;
        output.drawImage(
          terrainBuffer,
          0,
          0,
          terrainBuffer.width,
          terrainBuffer.height,
          j * drawnTileSize * terrainChunkSize - state[0],
          i * drawnTileSize * terrainChunkSize - state[1],
          drawnTileSize * terrainChunkSize,
          drawnTileSize * terrainChunkSize,
        );
      }
    }

    // Draw the entities
    entities.drawAll(output, state);

    // Draw the region particles
    for (const particle of activeParticles) {
      particle.draw(output, -1 * state[0], -1 * state[1]);
    }

    if (settings.effect === "drained") {
      output.globalCompositeOperation = "source-over";
    }
  }
  if (settings.show_fps) {
    output.fillStyle = "white";
    output.fillRect(0, 0, 20, 20);
    output.fillStyle = "red";
    output.fillText(String(Math.floor(1000 / (now - lastDraw))), 0, 10);
    lastDraw = now;
  }
  if (settings.show_hitmappings) {
    entities.drawHitmappings(output, state);
  }

  // Update each region particle
  const { steps } = particleClock.advance(now);
  for (let step = 0; step < steps; step++) {
    for (let i = activeParticles.length - 1; i >= 0; i--) {
      if (activeParticles[i]!.tick()) {
        activeParticles.splice(i, 1);
      }
    }
  }

  if (settings.effect === "blindness") {
    output.fillStyle = "rgba(0, 0, 0, 0.85)";
    output.fillRect(0, 0, output.canvas.width, output.canvas.height);
  } else if (settings.effect === "flip") {
    output.restore();
  }
}

async function redrawTerrain() {
  activeParticles.splice(0, activeParticles.length);
  const [tileset] = await images.waitFor(level.getTileset());
  const tileSize = tileset.width / tilesPerRow;
  const bufferSize = tileSize * terrainChunkSize;

  const terrain = level.getTerrain();
  const hitmap = level.getHitmap();
  const terrainH = terrain.length;
  const terrainW = terrain[0]!.length;

  for (let y = 0; y < Math.ceil(terrainH / terrainChunkSize); y++) {
    const buf = new Array(Math.ceil(terrainW / terrainChunkSize));
    for (let x = 0; x < Math.ceil(terrainW / terrainChunkSize); x++) {
      const buffer = document.createElement("canvas");
      buf[x] = buffer;
      buffer.height = bufferSize;
      buffer.width = bufferSize;
      const bufferCtx = canvases.prepareContext(buffer.getContext("2d")!);
      for (let i = 0; i < terrainChunkSize; i++) {
        if (y * terrainChunkSize + i >= terrain.length) continue;
        const terrainRow = terrain[y * terrainChunkSize + i]!;
        for (let j = 0; j < terrainChunkSize; j++) {
          if (x * terrainChunkSize + j >= terrainRow.length) continue;
          const cell = terrainRow[x * terrainChunkSize + j]!;
          bufferCtx.drawImage(
            tileset,
            (cell % tilesPerRow) * tileSize,
            Math.floor(cell / tilesPerRow) * tileSize,
            tileSize,
            tileSize,
            j * tileSize,
            i * tileSize,
            tileSize,
            tileSize,
          );
          if (settings.show_hitmap) {
            if (hitmap[y * terrainChunkSize + i]![x * terrainChunkSize + j]) {
              bufferCtx.strokeStyle = "red";
              bufferCtx.beginPath();
              bufferCtx.moveTo(j * tileSize, i * tileSize);
              bufferCtx.lineTo((j + 1) * tileSize, (i + 1) * tileSize);
              bufferCtx.moveTo((j + 1) * tileSize, i * tileSize);
              bufferCtx.lineTo(j * tileSize, (i + 1) * tileSize);
              bufferCtx.stroke();
              bufferCtx.closePath();
            }
          }
          if (settings.show_tileval) {
            bufferCtx.fillStyle = "blue";
            bufferCtx.font = "8px monospace";
            bufferCtx.fillText(String(cell), j * tileSize, i * tileSize + 8);
          }
        }
      }

      if (settings.show_hitmap) {
        for (const portal of level.getPortals()) {
          const hostChunkX = Math.floor(portal.x / terrainChunkSize);
          const hostChunkY = Math.floor(portal.y / terrainChunkSize);
          // Only draw portals in this chunk
          if (hostChunkX !== x || hostChunkY !== y) {
            continue;
          }
          const bufferX =
            (portal.x / terrainChunkSize - hostChunkX) *
            terrainChunkSize *
            tileSize;
          const bufferY =
            (portal.y / terrainChunkSize - hostChunkY) *
            terrainChunkSize *
            tileSize;
          bufferCtx.beginPath();
          bufferCtx.moveTo(bufferX, bufferY);
          bufferCtx.fillStyle = "yellow";
          bufferCtx.font = "10px monospace";
          bufferCtx.fillText(portal.target, bufferX, bufferY);
          bufferCtx.strokeStyle = "green";
          bufferCtx.lineTo(bufferX + tileSize * portal.width, bufferY);
          bufferCtx.lineTo(
            bufferX + tileSize * portal.width,
            bufferY + tileSize * portal.height,
          );
          bufferCtx.lineTo(bufferX, bufferY + tileSize * portal.height);
          bufferCtx.lineTo(bufferX, bufferY);
          bufferCtx.stroke();
          bufferCtx.closePath();
        }
      }
    }
    terrainBuffers[y] = buf;
  }
}

function setState(
  x: number,
  y: number,
  w: number,
  h: number,
  x2: number,
  y2: number,
  w2: number,
  h2: number,
) {
  state[0] = x;
  state[1] = y;
  state[2] = w;
  state[3] = h;
  state[4] = x2;
  state[5] = y2;
  state[6] = w2;
  state[7] = h2;
}

// The old level stays on the canvas until there is a new one to draw.
export function start() {
  document.body.className = "";
  particleClock.reset(performance.now());
}
export function stop() {
  document.body.className = "loading";
}

// That can take a while without a connection, so make way for the spinner.
comm.connection.on("disconnected", () => {
  terrainBuffers = [];
  const output = canvases.getContext("output");
  output.clearRect(0, 0, output.canvas.width, output.canvas.height);
});

level.on("pause", stop);
level.on("unpause", start);
level.on("stateUpdated", setState);
level.on("redraw", redrawTerrain);
