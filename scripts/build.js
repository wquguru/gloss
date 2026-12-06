import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = `${root}dist`;

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const common = { bundle: true, target: "chrome120", logLevel: "warning", absWorkingDir: root };

await build({ ...common, entryPoints: ["src/background.js"], outfile: "dist/background.js", format: "esm" });
await build({
  ...common,
  entryPoints: { x: "src/content/x.js", grok: "src/content/grok.js", options: "src/options.js" },
  outdir: "dist",
  format: "iife",
});
await cp(`${root}src/static`, dist, { recursive: true });

console.log(`built ${dist}`);
