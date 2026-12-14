// Builds the generic Vue frontend in static/src once and stores the result
// in prebuilt/. Every generated app ships this bundle, renamed after its app
// id, so apps work (and previews boot) without running npm.
//
//   node scripts/build-frontend.mjs            rebuild prebuilt/
//   node scripts/build-frontend.mjs --check    fail if prebuilt/ is stale
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const staticDir = join(root, "static");
const prebuiltDir = join(root, "prebuilt");
const NAME = "naechste_app";

// Everything that influences the bundle.
const INPUTS = ["src", "vite.config.ts", "tsconfig.json"];
const FRONTEND_DEPENDENCIES = JSON.parse(readFileSync(join(root, "src", "frontend-dependencies.json"), "utf8"));

function walk(path) {
  return statSync(path).isDirectory()
    ? readdirSync(path).sort().flatMap((n) => walk(join(path, n)))
    : [path];
}

function inputHash() {
  const hash = createHash("sha256");
  for (const input of INPUTS) {
    for (const file of walk(join(staticDir, input))) {
      hash.update(file.slice(staticDir.length)).update(readFileSync(file));
    }
  }
  hash.update(JSON.stringify(FRONTEND_DEPENDENCIES));
  return hash.digest("hex");
}

const hash = inputHash();
const manifestPath = join(prebuiltDir, "manifest.json");

if (process.argv.includes("--check")) {
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
  if (manifest.inputHash !== hash) {
    console.error("prebuilt/ is stale: run `pnpm --filter @naechste/generator build:frontend`");
    process.exit(1);
  }
  console.log("prebuilt/ is up to date");
  process.exit(0);
}

const work = mkdtempSync(join(tmpdir(), "naechste-frontend-"));
try {
  for (const input of INPUTS) cpSync(join(staticDir, input), join(work, input), { recursive: true });
  writeFileSync(
    join(work, "package.json"),
    JSON.stringify({
      name: NAME,
      private: true,
      type: "module",
      browserslist: ["extends @nextcloud/browserslist-config"],
      ...FRONTEND_DEPENDENCIES,
    }, null, 2),
  );
  execFileSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: work, stdio: "inherit" });
  execFileSync("npx", ["vite", "build"], { cwd: work, stdio: "inherit" });

  rmSync(prebuiltDir, { recursive: true, force: true });
  mkdirSync(prebuiltDir, { recursive: true });
  const files = {};
  for (const dir of ["js", "css"]) {
    for (const name of readdirSync(join(work, dir))) {
      if (name.endsWith(".map")) continue;
      let contents = readFileSync(join(work, dir, name), "utf8");
      // Drop the source map reference; maps are not shipped.
      contents = contents.replace(/\n?\/\/# sourceMappingURL=.*$/m, "");
      // Name files after a placeholder the generator swaps for the app id.
      const target = name.replace(`${NAME}-`, "__APP_ID__-");
      writeFileSync(join(prebuiltDir, `${dir}__${target}`), contents);
      files[`${dir}/${target}`] = `${dir}__${target}`;
    }
  }
  writeFileSync(manifestPath, JSON.stringify({ inputHash: hash, files }, null, 2) + "\n");
  console.log(`prebuilt ${Object.keys(files).length} files`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
