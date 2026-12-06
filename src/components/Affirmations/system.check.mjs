// Guard for the affirmations design system: fails when a raw colour, curve
// or duration shows up outside system.css. Run: node src/components/Affirmations/system.check.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// the files that have moved onto the system; add a file here once it has
const FILES = ["Cookie.tsx", "FoldedNote.tsx", "cookie.module.css", "system.ts", "experience.module.css"];
const RULES = [
  [/#[0-9a-fA-F]{3,8}\b/, "raw hex colour: use a --aff- colour role"],
  [/rgba?\(\s*\d/, "raw rgb() colour: use a --aff- colour role"],
  [/cubic-bezier\(\s*\d/, "raw curve: use --aff-ease"],
  [/["'`\s(]\d+ms\b/, "raw duration: use a --aff-dur- token"],
];

let bad = 0;
for (const f of FILES) {
  readFileSync(join(here, f), "utf8")
    .split("\n")
    .forEach((line, i) => {
      // the grain SVG is a noise recipe, not a colour
      if (line.includes("feColorMatrix")) return;
      for (const [re, why] of RULES) {
        if (re.test(line)) {
          bad++;
          console.error(`${f}:${i + 1} - [tokens] ${why}\n    ${line.trim()}`);
        }
      }
    });
}
if (bad) {
  console.error(`\n${bad} raw value(s). Add a role to system.css first, then use it.`);
  process.exit(1);
}
console.log(`system.check: ${FILES.length} files clean`);
