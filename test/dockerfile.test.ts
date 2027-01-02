import * as assert from "node:assert";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const BUNDLES = ["client.js", "spectate.js", "soundEditor.js"];

/**
 * What the image has of ours when it builds the browser bundles: everything
 * copied from the repository in the stages that lead up to that.
 */
function copiedForClientBuild(): string[] {
  const dockerfile = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf-8");
  const [before] = dockerfile.split("RUN npm run build:client");
  assert.ok(before && before !== dockerfile, "the image builds no bundles");
  return [...before.matchAll(/^COPY (?!--from)(.+) \S+$/gm)].flatMap(
    ([, sources]) => sources!.split(" "),
  );
}

/** Builds the browser bundles from some of the repository, and reads them. */
function buildFrom(sources: string[]): Record<string, string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "loa-client-"));
  try {
    for (const source of sources) {
      fs.cpSync(path.join(ROOT, source), path.join(dir, source), {
        recursive: true,
        // Recordings and pictures are not bundled, and bundles are not built
        // from bundles.
        filter: (file) => path.dirname(file) !== path.join(ROOT, "www"),
      });
    }
    fs.symlinkSync(
      path.join(ROOT, "node_modules"),
      path.join(dir, "node_modules"),
    );
    execFileSync(process.execPath, ["scripts/clientBuild.ts"], { cwd: dir });
    return Object.fromEntries(
      BUNDLES.map((name) => [
        name,
        fs.readFileSync(path.join(dir, "www", name), "utf-8"),
      ]),
    );
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

describe("the Docker image", () => {
  it("builds the same bundles as a checkout does", () => {
    const copied = copiedForClientBuild();
    const inImage = buildFrom(copied);
    const inCheckout = buildFrom([
      ...new Set([
        ...copied,
        ...fs.readdirSync(ROOT).filter((file) => /^tsconfig.*json$/.test(file)),
      ]),
    ]);
    for (const name of BUNDLES) {
      // Not assert.strictEqual, which would print both files.
      assert.ok(
        inImage[name] === inCheckout[name],
        `${name} starts ${inImage[name]!.slice(0, 20)} in the image and ` +
          `${inCheckout[name]!.slice(0, 20)} in a checkout`,
      );
      assert.ok(inImage[name]!.startsWith('"use strict";'), name);
    }
  });
});
