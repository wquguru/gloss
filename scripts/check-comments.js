import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);

const checks = [
  { test: (f) => f.endsWith(".html") || f.endsWith(".svg"), pattern: /<!--/ },
  { test: (f) => f.endsWith(".css") || f.endsWith(".html"), pattern: /\/\*/ },
  {
    test: (f) => f.startsWith(".githooks/") || f.endsWith(".sh"),
    lines: (text) => text.split("\n").slice(1).some((line) => /^\s*#/.test(line)),
  },
];

const offenders = [];
for (const file of files) {
  const rules = checks.filter((c) => c.test(file));
  if (!rules.length) continue;
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch {
    continue;
  }
  if (rules.some((r) => (r.pattern ? r.pattern.test(text) : r.lines(text)))) offenders.push(file);
}

if (offenders.length) {
  console.error(`Comments are not allowed:\n${offenders.map((f) => `  ${f}`).join("\n")}`);
  process.exit(1);
}
