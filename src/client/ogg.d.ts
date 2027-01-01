/** What esbuild's `binary` loader makes of one: see `scripts/clientBuild.ts`. */
declare module "*.ogg" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
