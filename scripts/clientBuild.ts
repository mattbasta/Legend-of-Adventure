import * as esbuild from "esbuild";

export const clientBuildOptions = {
  entryPoints: {
    client: "src/client/index.ts",
    // The page at /spectate/EID.
    spectate: "src/client/spectate.ts",
  },
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  outdir: "www",
  sourcemap: true,
} satisfies esbuild.BuildOptions;

if (import.meta.main) {
  await esbuild.build({ ...clientBuildOptions, minify: true });
  console.log("Built www/client.js and www/spectate.js");
}
