import * as esbuild from "esbuild";

export const clientBuildOptions = {
  entryPoints: {
    client: "src/client/index.ts",
    // The page at /spectate/EID.
    spectate: "src/client/spectate.ts",
    // The page at /editor/sounds.
    soundEditor: "src/client/editor/index.ts",
  },
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  // The recorded letters that speech is made of.
  loader: { ".ogg": "binary" },
  outdir: "www",
  sourcemap: true,
} satisfies esbuild.BuildOptions;

if (import.meta.main) {
  await esbuild.build({ ...clientBuildOptions, minify: true });
  console.log("Built www/client.js, www/spectate.js and www/soundEditor.js");
}
