#!/usr/bin/env node
/**
 * Publishes the ten theme packages (themes/<id>, `@qodalis/site-theme-<id>`) to npm, the way `qd publish` does for a theme:
 * check the folder with the engine's own `theme check`, pack it, check the packed files again, publish that same tarball.
 * Folders starting with `_` (the test fixture) are never published. A theme whose version is already on npm is skipped, and a
 * theme whose version differs from the engine's fails the run (they are released together).
 *
 * Needs the engine built (`npm run build`). `--dry-run` does everything except `npm publish`; CI runs it on every PR.
 * Publishing uses NODE_AUTH_TOKEN (npm reads it from the .npmrc that actions/setup-node writes).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const bin = path.join(root, "dist", "bin.js");
const dryRun = process.argv.includes("--dry-run");
const engine = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

if (!fs.existsSync(bin)) {
  console.error("dist/bin.js is missing: run `npm run build` first.");
  process.exit(1);
}

const check = (dir) => {
  const r = spawnSync(process.execPath, [bin, "theme", "check", dir], { encoding: "utf8" });
  process.stdout.write(r.stdout || "");
  process.stderr.write(r.stderr || "");
  if (r.status !== 0) throw new Error(`theme check failed for ${dir}`);
};

const onNpm = (spec) => spawnSync("npm", ["view", spec, "version"], { stdio: "ignore" }).status === 0;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "site-themes-"));
const ids = fs
  .readdirSync(path.join(root, "themes"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
  .map((d) => d.name)
  .sort();
const problems = [];
let published = 0;

try {
  for (const id of ids) {
    const dir = path.join(root, "themes", id);
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
      const spec = `${pkg.name}@${pkg.version}`;
      console.log(`\n== ${spec}`);
      if (pkg.name !== `@qodalis/site-theme-${id}`) throw new Error(`the name is ${pkg.name}, expected @qodalis/site-theme-${id}`);
      if (pkg.version !== engine.version) throw new Error(`the version is ${pkg.version}, the engine is ${engine.version}: they are released together`);
      if (onNpm(spec)) {
        console.log(`${spec} is already on npm, skipping.`);
        continue;
      }
      check(dir);
      const out = path.join(tmp, id);
      fs.mkdirSync(out);
      const packed = JSON.parse(execFileSync("npm", ["pack", dir, "--pack-destination", out, "--json", "--ignore-scripts"], { encoding: "utf8" }))[0];
      const tarball = path.join(out, packed.filename);
      console.log(`${packed.filename}: ${packed.entryCount} files, ${packed.size} bytes packed, ${packed.unpackedSize} unpacked`);
      // The packed files are what users get: check them again
      execFileSync("tar", ["-xzf", tarball, "-C", out]);
      check(path.join(out, "package"));
      if (dryRun) {
        console.log("dry run: not publishing.");
        continue;
      }
      execFileSync("npm", ["publish", tarball, "--access", "public", "--ignore-scripts"], { stdio: "inherit" });
      published++;
    } catch (e) {
      console.error(`FAILED ${id}: ${e.message}`);
      problems.push(id);
    }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${ids.length} themes, ${published} published${dryRun ? " (dry run)" : ""}, ${problems.length} failed.`);
process.exit(problems.length ? 1 : 0);
