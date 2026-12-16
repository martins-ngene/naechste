import type { GeneratedFile } from "./render/index.js";
import { NEXTCLOUD_STABLE } from "./render/context.js";
import { RESERVED_APP_IDS } from "./spec.js";

/**
 * App Store pre-checks.
 *
 * Runs on the generated files (no network, no PHP) and lists what the
 * Nextcloud App Store will ask for before the app can be published:
 * blocking problems ("fail"), things to fix or add first ("warn"), and
 * steps only the author can do ("todo"), such as signing the release.
 * Works in the browser and on the server.
 */

export type AppStoreCheckStatus = "pass" | "warn" | "fail" | "todo";

export interface AppStoreCheck {
  id: string;
  title: string;
  status: AppStoreCheckStatus;
  details: string;
}

export interface AppStoreReport {
  appId: string;
  /** True when nothing failed; warnings and todos remain possible. */
  ready: boolean;
  checks: AppStoreCheck[];
}

/** Licences accepted by the App Store (info.xsd), SPDX ids. */
const LICENCES = new Set([
  "0BSD",
  "AGPL-3.0-only",
  "AGPL-3.0-or-later",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSD-3-Clause-Clear",
  "CC0-1.0",
  "EUPL-1.2",
  "FSFAP",
  "GPL-2.0-or-later",
  "GPL-3.0-only",
  "GPL-3.0-or-later",
  "LGPL-2.1-or-later",
  "LGPL-3.0-only",
  "LGPL-3.0-or-later",
  "MIT",
  "MPL-2.0",
  "agpl",
  "apache",
  "gpl3",
  "mit",
  "mpl",
]);

const APP_ID = /^[a-z]+[a-z0-9_]*[a-z0-9]+$/;
const SEMVER = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;
const DEFAULT_AUTHOR = "Nächste";
const DEFAULT_BUGS = "https://github.com/martins-ngene/naechste/issues";
const FORBIDDEN_PATHS = [/^\.git\//, /(^|\/)node_modules\//, /(^|\/)\.env$/, /\.(pem|key)$/];

function tag(xml: string, name: string): string | undefined {
  const match = new RegExp(`<${name}(\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  if (!match) return undefined;
  return match[2]!.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1").trim();
}

function attr(xml: string, name: string, attribute: string): string | undefined {
  const match = new RegExp(`<${name}\\s[^>]*${attribute}="([^"]*)"`).exec(xml);
  return match?.[1];
}

export function checkForAppStore(files: readonly GeneratedFile[]): AppStoreReport {
  const byPath = new Map(files.map((f) => [f.path, f.contents]));
  const checks: AppStoreCheck[] = [];
  const add = (id: string, title: string, status: AppStoreCheckStatus, details: string) =>
    checks.push({ id, title, status, details });

  const xml = byPath.get("appinfo/info.xml");
  if (!xml) {
    add("info", "appinfo/info.xml", "fail", "The app has no appinfo/info.xml.");
    return { appId: "", ready: false, checks };
  }

  const appId = tag(xml, "id") ?? "";
  if (!APP_ID.test(appId) || appId.length > 32) {
    add("id", "App id", "fail", `"${appId}" is not a valid App Store id (lowercase letters, digits and underscores, at most 32 characters).`);
  } else if (RESERVED_APP_IDS.has(appId)) {
    add("id", "App id", "fail", `"${appId}" is used by Nextcloud itself.`);
  } else {
    add("id", "App id", "pass", `"${appId}" is a valid id. Register it on the App Store before the first release; the name must not be taken.`);
  }

  for (const [name, max] of [["name", 128], ["summary", 128]] as const) {
    const value = tag(xml, name);
    if (!value) add(name, `App ${name}`, "fail", `info.xml has no <${name}>.`);
    else if (value.length > max) add(name, `App ${name}`, "fail", `<${name}> is longer than ${max} characters.`);
    else add(name, `App ${name}`, "pass", value);
  }

  const description = tag(xml, "description") ?? "";
  if (!description) add("description", "Description", "fail", "info.xml has no <description>.");
  else if (description.length < 100) {
    add("description", "Description", "warn", "The description is short. The App Store shows it on the app page; a few sentences on what the app does and who it is for help people find it.");
  } else add("description", "Description", "pass", `${description.length} characters.`);

  const version = tag(xml, "version") ?? "";
  if (!SEMVER.test(version)) add("version", "Version", "fail", `"${version}" is not a semantic version like 1.0.0.`);
  else add("version", "Version", "pass", version);

  const licence = tag(xml, "licence") ?? "";
  if (!LICENCES.has(licence)) add("licence", "Licence", "fail", `"${licence}" is not a licence the App Store accepts.`);
  else if (!byPath.has("LICENSE") && !byPath.has("COPYING")) add("licence", "Licence", "warn", `${licence}, but the app has no LICENSE file.`);
  else add("licence", "Licence", "pass", licence);

  const author = tag(xml, "author") ?? "";
  if (!author) add("author", "Author", "fail", "info.xml has no <author>.");
  else if (author === DEFAULT_AUTHOR) {
    add("author", "Author", "warn", "The author is still \"Nächste\". Put your own name (and email) under Publishing details.");
  } else add("author", "Author", "pass", author);

  const bugs = tag(xml, "bugs") ?? "";
  if (!/^https?:\/\//.test(bugs)) add("bugs", "Bug tracker", "fail", "info.xml needs a <bugs> URL.");
  else if (bugs === DEFAULT_BUGS) {
    add("bugs", "Bug tracker", "warn", "Bugs are reported to the Nächste repository. Export the app to GitHub, or set your repository under Publishing details, so reports reach you.");
  } else add("bugs", "Bug tracker", "pass", bugs);

  if (tag(xml, "repository") || tag(xml, "website")) add("repository", "Source code link", "pass", tag(xml, "repository") ?? tag(xml, "website")!);
  else add("repository", "Source code link", "warn", "Add a repository URL so people can read the code (the App Store shows it on the app page).");

  if (/<screenshot[\s>]/.test(xml)) add("screenshot", "Screenshot", "pass", "At least one screenshot is listed.");
  else add("screenshot", "Screenshot", "warn", "Add a <screenshot> URL (an https link to a PNG). Apps without one rank lower in the App Store.");

  const min = attr(xml, "nextcloud", "min-version");
  const max = attr(xml, "nextcloud", "max-version");
  if (!min || !max) add("compat", "Nextcloud versions", "fail", "info.xml must give min-version and max-version for nextcloud.");
  else if (Number(max) < Number(NEXTCLOUD_STABLE)) add("compat", "Nextcloud versions", "warn", `Supports ${min} to ${max}, but the current release is ${NEXTCLOUD_STABLE}.`);
  else add("compat", "Nextcloud versions", "pass", min === max ? `Nextcloud ${min}` : `Nextcloud ${min} to ${max}`);

  const icon = byPath.get("img/app.svg");
  if (!icon) add("icon", "App icon", "warn", "Add img/app.svg (white, for the top bar) and img/app-dark.svg.");
  else if (!byPath.has("img/app-dark.svg")) add("icon", "App icon", "warn", "Add img/app-dark.svg for light backgrounds.");
  else add("icon", "App icon", "pass", "img/app.svg and img/app-dark.svg");

  if (byPath.has("CHANGELOG.md")) add("changelog", "Changelog", "pass", "CHANGELOG.md");
  else add("changelog", "Changelog", "warn", "Add a CHANGELOG.md; the App Store shows the entry for each release.");

  const forbidden = files.filter((f) => FORBIDDEN_PATHS.some((p) => p.test(f.path))).map((f) => f.path);
  if (forbidden.length) add("files", "Release contents", "fail", `Remove before publishing: ${forbidden.join(", ")}`);
  else add("files", "Release contents", "pass", `${files.length} files, no secrets, git data or node_modules.`);

  const builtJs = files.some((f) => f.path.startsWith("js/") && f.path.endsWith(".mjs"));
  if (byPath.has("package.json") && !builtJs) add("build", "Built frontend", "fail", "package.json is present but js/ holds no build. Run npm run build before packaging.");
  else add("build", "Built frontend", "pass", "The frontend bundle is prebuilt in js/.");

  add("archive", "Release archive", "pass", `Download the .tar.gz: it holds one folder named ${appId || "after the app id"}, as the App Store requires.`);
  add("signing", "Signed release", "todo", "Request a certificate for the app id on apps.nextcloud.com, then sign the .tar.gz with it (openssl dgst -sha512 -sign <app>.key <archive> | openssl base64). Only you can do this.");

  return { appId, ready: checks.every((c) => c.status !== "fail"), checks };
}
