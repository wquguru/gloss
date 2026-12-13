import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = process.env.GLOSS_LOCAL_DIR ?? join(homedir(), "Library", "Application Support", "gloss-local");
const run = (args) => execFileSync("npm", args, { cwd: root, stdio: "inherit" });

const existing = await readdir(target).catch(() => null);
if (existing?.length && !existing.includes("manifest.json")) {
  console.error(`${target} is not empty and holds no manifest.json; refusing to overwrite it`);
  process.exit(1);
}

run(["run", "lint"]);
run(["test"]);
execFileSync("node", ["scripts/build.js", "--dev"], { cwd: root, stdio: "inherit" });

await mkdir(target, { recursive: true });
for (const entry of existing ?? []) await rm(join(target, entry), { recursive: true, force: true });
await cp(join(root, "dist"), target, { recursive: true });

const key = (await readFile(join(root, "scripts/dev-key.txt"), "utf8")).trim();
const hex = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32);
const id = [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
console.log(`installed to ${target}`);
console.log(`extension id ${id}; reload it at chrome://extensions`);
