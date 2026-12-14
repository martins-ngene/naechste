import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { MAX_TABLE_NAME_LENGTH, tableName } from "./naming.js";
import type { GeneratedFile } from "./render/index.js";
import type { AppSpec } from "./spec.js";

/**
 * Checks a generated app the way the App Store and a real server would:
 * spec rules, PHP syntax, info.xml against Nextcloud's schema, and a full
 * frontend build. Node only (spawns php, xmllint, docker and npm).
 */

const run = promisify(execFile);

export interface CheckResult {
  name: string;
  status: "passed" | "failed" | "skipped";
  details?: string;
}

export interface ValidationReport {
  ok: boolean;
  checks: CheckResult[];
}

export interface ValidateOptions {
  /** Skip `npm install && npm run build` (slow). */
  skipBuild?: boolean;
  /** Reuse an existing node_modules folder by symlinking it into the app. */
  nodeModules?: string;
  /** Docker image used for `php -l` when PHP is not installed locally. */
  phpImage?: string;
  log?: (message: string) => void;
}

const SCHEMA_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "schema",
  "info.xsd",
);

/** Rules beyond the zod schema that depend on derived names. */
export function checkSpec(spec: AppSpec): string[] {
  const issues: string[] = [];
  const tables = new Map<string, string>();
  for (const entity of spec.entities) {
    const table = tableName(spec, entity);
    if (table.length > MAX_TABLE_NAME_LENGTH) {
      issues.push(`table name ${table} is longer than ${MAX_TABLE_NAME_LENGTH} characters`);
    }
    const other = tables.get(table);
    if (other) {
      issues.push(`entities ${other} and ${entity.name} map to the same table ${table}`);
    }
    tables.set(table, entity.name);
    if (!entity.views.includes("list") && !entity.views.includes("form")) {
      issues.push(`entity ${entity.name} needs a list or a form view to be reachable`);
    }
  }
  return issues;
}

export function writeFiles(files: GeneratedFile[], outDir: string): void {
  for (const file of files) {
    const target = resolve(outDir, file.path);
    if (relative(resolve(outDir), target).startsWith("..")) {
      throw new Error(`Refusing to write outside ${outDir}: ${file.path}`);
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.contents);
  }
}

async function has(command: string, args = ["--version"]): Promise<boolean> {
  try {
    await run(command, args, { timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
}

function listFiles(dir: string, ext: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules" || name === "vendor") return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listFiles(path, ext);
    return path.endsWith(ext) ? [path] : [];
  });
}

const errorText = (error: unknown) => {
  const e = error as { stdout?: string; stderr?: string; message?: string };
  return [e.stdout, e.stderr].filter(Boolean).join("\n").trim() || e.message || String(error);
};

export async function checkPhpSyntax(dir: string, phpImage = "php:8.3-cli"): Promise<CheckResult> {
  const name = "php -l";
  const files = listFiles(dir, ".php").map((f) => relative(dir, f));
  if (files.length === 0) return { name, status: "failed", details: "no PHP files found" };
  const script = 'for f in "$@"; do php -l "$f" >/dev/null || exit 1; done';
  try {
    if (await has("php", ["-v"])) {
      await run("sh", ["-c", script, "sh", ...files], { cwd: dir });
      return { name, status: "passed", details: `${files.length} files (local php)` };
    }
    if (await has("docker", ["info"])) {
      await run(
        "docker",
        ["run", "--rm", "-v", `${resolve(dir)}:/app:ro`, "-w", "/app", phpImage, "sh", "-c", script, "sh", ...files],
        { timeout: 300_000 },
      );
      return { name, status: "passed", details: `${files.length} files (${phpImage})` };
    }
    return { name, status: "skipped", details: "neither php nor docker is available" };
  } catch (error) {
    return { name, status: "failed", details: errorText(error) };
  }
}

export async function checkInfoXml(dir: string): Promise<CheckResult> {
  const name = "info.xml schema";
  const info = join(dir, "appinfo", "info.xml");
  if (!existsSync(info)) return { name, status: "failed", details: "appinfo/info.xml is missing" };
  if (!(await has("xmllint"))) {
    return { name, status: "skipped", details: "xmllint is not installed (libxml2-utils)" };
  }
  try {
    await run("xmllint", ["--noout", "--schema", SCHEMA_PATH, info]);
    return { name, status: "passed" };
  } catch (error) {
    return { name, status: "failed", details: errorText(error) };
  }
}

export async function checkFrontendBuild(
  dir: string,
  appId: string,
  nodeModules?: string,
): Promise<CheckResult> {
  const name = "frontend build";
  try {
    const target = join(dir, "node_modules");
    if (nodeModules && !existsSync(target)) {
      symlinkSync(resolve(nodeModules), target, "dir");
    } else if (!existsSync(target)) {
      await run("npm", ["install", "--no-audit", "--no-fund"], { cwd: dir, timeout: 600_000 });
    }
    await run("npm", ["run", "build"], { cwd: dir, timeout: 600_000 });
    const bundle = join(dir, "js", `${appId}-main.mjs`);
    if (!existsSync(bundle)) {
      return { name, status: "failed", details: `js/${appId}-main.mjs was not produced` };
    }
    return { name, status: "passed", details: `js/${appId}-main.mjs` };
  } catch (error) {
    return { name, status: "failed", details: errorText(error).slice(-2000) };
  }
}

/** Runs every check against an app already written to `dir`. */
export async function validateApp(
  spec: AppSpec,
  dir: string,
  options: ValidateOptions = {},
): Promise<ValidationReport> {
  const log = options.log ?? (() => {});
  const checks: CheckResult[] = [];
  const record = (result: CheckResult) => {
    checks.push(result);
    log(`${result.status === "passed" ? "✓" : result.status === "skipped" ? "-" : "✗"} ${result.name}${result.details ? `: ${result.details}` : ""}`);
  };

  const specIssues = checkSpec(spec);
  record({
    name: "spec rules",
    status: specIssues.length ? "failed" : "passed",
    details: specIssues.join("; ") || undefined,
  });
  record(await checkInfoXml(dir));
  record(await checkPhpSyntax(dir, options.phpImage));
  if (options.skipBuild) {
    record({ name: "frontend build", status: "skipped", details: "--skip-build" });
  } else {
    record(await checkFrontendBuild(dir, spec.appId, options.nodeModules));
  }

  return { ok: checks.every((c) => c.status !== "failed"), checks };
}
