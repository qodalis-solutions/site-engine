#!/usr/bin/env node
/**
 * Checks that everything package.json promises exists: main, module, types,
 * every path in exports and bin, and every non-negated entry of files.
 * Runs in prepublishOnly, after the build, and in CI.
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const wanted = new Set();

function collect(value) {
  if (typeof value === "string") wanted.add(value);
  else if (value && typeof value === "object") Object.values(value).forEach(collect);
}

["main", "module", "types"].forEach((key) => pkg[key] && wanted.add(pkg[key]));
collect(pkg.exports);
collect(pkg.bin);
(pkg.files || []).filter((f) => !f.startsWith("!")).forEach((f) => wanted.add(f));

const missing = [...wanted].filter((p) => !fs.existsSync(path.join(root, p)));
if (missing.length) {
  console.error(`package.json points at files that do not exist (run npm run build?):\n  ${missing.join("\n  ")}`);
  process.exit(1);
}
console.log(`${wanted.size} paths in main, exports, bin and files exist.`);
