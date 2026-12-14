#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { promptToSpec } from "./openai.js";
import { specToFiles } from "./render/index.js";
import { parseAppSpec, type AppSpec } from "./spec.js";
import { validateApp, writeFiles } from "./validate.js";

const USAGE = `Usage:
  gen "<prompt>" [--out ./out/<appId>]
  gen --spec spec.json [--out ./out/<appId>]

Options:
  --out <dir>            Where to write the app (default: ./out/<appId>)
  --apps-dir <dir>       Write the app to <dir>/<appId>, e.g. a custom_apps folder
  --spec <file>          Render an existing spec instead of calling OpenAI
  --author "Name <mail>" Author written to info.xml
  --skip-build           Skip npm install and the frontend build
  --node-modules <dir>   Reuse an existing node_modules for the build
  --no-validate          Only write the files
`;

/** Loads the nearest .env walking up from the current directory. */
function loadEnv(from: string) {
  let dir = from;
  for (;;) {
    const file = join(dir, ".env");
    if (existsSync(file)) {
      process.loadEnvFile(file);
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

function parseAuthor(value: string | undefined) {
  if (!value) return undefined;
  const match = /^(.*?)\s*<([^>]+)>\s*$/.exec(value);
  return match ? { name: match[1]!, email: match[2]! } : { name: value };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      "apps-dir": { type: "string" },
      spec: { type: "string" },
      author: { type: "string" },
      "skip-build": { type: "boolean", default: false },
      "node-modules": { type: "string" },
      "no-validate": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  // pnpm runs package scripts from the package folder; resolve paths
  // against the folder the command was typed in.
  const cwd = process.env.INIT_CWD ?? process.cwd();
  const prompt = positionals.join(" ").trim();

  if (values.help || (!prompt && !values.spec)) {
    console.log(USAGE);
    process.exit(values.help ? 0 : 1);
  }

  loadEnv(cwd);

  let spec: AppSpec;
  if (values.spec) {
    const raw = JSON.parse(readFileSync(resolve(cwd, values.spec), "utf8"));
    spec = parseAppSpec(raw.spec ?? raw);
  } else {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY is not set (see .env.example)");
    console.log("Designing the app spec…");
    const result = await promptToSpec(prompt, {
      apiKey,
      model: process.env.OPENAI_MODEL,
      logger: (message, data) => console.log(`  ${message}`, data ? JSON.stringify(data) : ""),
    });
    spec = result.spec;
    console.log(
      `  ${result.usage.model}: ${result.usage.promptTokens} prompt + ${result.usage.completionTokens} completion tokens`,
    );
  }

  const outDir = values.out
    ? resolve(cwd, values.out)
    : resolve(cwd, values["apps-dir"] ?? "out", spec.appId);
  const files = specToFiles(spec, { author: parseAuthor(values.author) });
  writeFiles(files, outDir);
  writeFileSync(`${outDir}.spec.json`, JSON.stringify(spec, null, 2) + "\n");
  console.log(`Wrote ${files.length} files to ${outDir} (spec: ${outDir}.spec.json)`);

  if (values["no-validate"]) return;
  console.log("Validating…");
  const report = await validateApp(spec, outDir, {
    skipBuild: values["skip-build"],
    nodeModules: values["node-modules"] ? resolve(cwd, values["node-modules"]) : undefined,
    log: (line) => console.log(`  ${line}`),
  });
  if (!report.ok) {
    console.error("Validation failed.");
    process.exit(2);
  }
  console.log("All checks passed.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
