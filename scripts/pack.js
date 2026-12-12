import { execFileSync } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = `${root}dist`;

const pkg = JSON.parse(await readFile(`${root}package.json`, "utf8"));
const manifest = JSON.parse(await readFile(`${dist}/manifest.json`, "utf8"));
if (manifest.version !== pkg.version) {
  console.error(`version mismatch: manifest ${manifest.version}, package.json ${pkg.version}`);
  process.exit(1);
}

if ("key" in manifest || "version_name" in manifest) {
  console.error("dist/ is a dev build (manifest has key or version_name); run npm run build first");
  process.exit(1);
}

const zip = `${root}${pkg.name}-${pkg.version}.zip`;
await rm(zip, { force: true });
execFileSync("zip", ["-r", "-X", "-q", zip, ".", "-x", "*.DS_Store"], { cwd: dist, stdio: "inherit" });

const listing = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").filter(Boolean);
if (!listing.includes("manifest.json")) {
  console.error("manifest.json is not at the zip root");
  process.exit(1);
}
console.log(`packed ${zip} (${listing.length} entries)`);
