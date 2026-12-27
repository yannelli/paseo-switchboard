// Writes server/version.ts from package.json. With --check, fails when they differ or when the
// optional tag argument does not match. The hub updater waits for this exact version after install.
import { readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const file = "server/version.ts";
const source = `// Paseo does not bundle imports outside server/ and shared/.\nexport const version = "${version}";\n`;
const [flag, tag] = process.argv.slice(2);

if (flag !== "--check") {
  writeFileSync(file, source);
} else if (readFileSync(file, "utf8") !== source) {
  fail(`${file} does not match package.json ${version}. Run node scripts/version.mjs.`);
} else if (tag !== undefined && tag !== `v${version}`) {
  fail(`Tag ${tag} does not match package.json ${version}.`);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
