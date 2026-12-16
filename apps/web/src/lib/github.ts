import "server-only";
import { clearCookie, readCookie, seal, serializeCookie, unseal } from "@/lib/cookies";
import { getEnv } from "@/lib/env";

/**
 * GitHub export: OAuth sign-in and pushing a generated app to a new repo.
 *
 * The OAuth token never reaches the browser. It lives in an encrypted,
 * HttpOnly cookie (SESSION_SECRET) for eight hours, and is only sent to
 * api.github.com.
 */

const SESSION_COOKIE = "gh_session";
const STATE_COOKIE = "gh_state";
const SESSION_SECONDS = 8 * 60 * 60;
const API = "https://api.github.com";

export interface GitHubSession {
  token: string;
  login: string;
  name: string | null;
  /** True when the token may create private repositories ("repo" scope). */
  canPrivate: boolean;
}

export class GitHubError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
    this.name = "GitHubError";
  }
}

export interface GitHubConfig {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
  appUrl: string;
}

/** The OAuth settings, or null when GitHub export is not configured. */
export function githubConfig(): GitHubConfig | null {
  const env = getEnv();
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSION_SECRET) return null;
  return {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    sessionSecret: env.SESSION_SECRET,
    appUrl: env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, ""),
  };
}

const isSecure = (config: GitHubConfig) => config.appUrl.startsWith("https://");

export function readSession(request: Request, config: GitHubConfig): GitHubSession | null {
  return unseal<GitHubSession>(readCookie(request, SESSION_COOKIE), config.sessionSecret);
}

export function sessionCookie(session: GitHubSession, config: GitHubConfig): string {
  return serializeCookie(SESSION_COOKIE, seal(session, config.sessionSecret), {
    maxAge: SESSION_SECONDS,
    secure: isSecure(config),
  });
}

export function clearSessionCookie(config: GitHubConfig): string {
  return clearCookie(SESSION_COOKIE, "/", isSecure(config));
}

export function stateCookie(state: string, config: GitHubConfig): string {
  return serializeCookie(STATE_COOKIE, state, { maxAge: 600, path: "/api/github", secure: isSecure(config) });
}

export function readState(request: Request): string | undefined {
  return readCookie(request, STATE_COOKIE);
}

export function clearStateCookie(config: GitHubConfig): string {
  return clearCookie(STATE_COOKIE, "/api/github", isSecure(config));
}

export function authorizeUrl(config: GitHubConfig, state: string, wantPrivate: boolean): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", `${config.appUrl}/api/github/callback`);
  // public_repo is enough for public repositories; private ones need repo.
  url.searchParams.set("scope", wantPrivate ? "repo" : "public_repo");
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "true");
  return url.toString();
}

type Fetch = typeof fetch;

async function api<T>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
  doFetch: Fetch = fetch,
): Promise<{ status: number; data: T; scopes: string[] }> {
  const response = await doFetch(`${API}${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "naechste",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: T;
  try {
    data = (text ? JSON.parse(text) : null) as T;
  } catch {
    throw new GitHubError(`GitHub answered ${response.status} with an unexpected body`);
  }
  const scopes = (response.headers.get("x-oauth-scopes") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!response.ok) {
    const message = (data as { message?: string } | null)?.message ?? `GitHub answered ${response.status}`;
    throw new GitHubError(message, response.status === 401 ? 401 : response.status === 422 ? 422 : 502);
  }
  return { status: response.status, data, scopes };
}

/** Exchanges the OAuth code for a token and reads who signed in. */
export async function completeSignIn(config: GitHubConfig, code: string, doFetch: Fetch = fetch): Promise<GitHubSession> {
  const response = await doFetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "naechste" },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: `${config.appUrl}/api/github/callback`,
    }),
  });
  const data = (await response.json()) as { access_token?: string; error_description?: string };
  if (!response.ok || !data.access_token) {
    throw new GitHubError(data.error_description ?? "GitHub did not return a token", 401);
  }
  const user = await api<{ login: string; name: string | null }>(data.access_token, "GET", "/user", undefined, doFetch);
  return {
    token: data.access_token,
    login: user.data.login,
    name: user.data.name,
    canPrivate: user.scopes.includes("repo"),
  };
}

export const REPO_NAME = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;

export interface ExportInput {
  repo: string;
  private: boolean;
  description: string;
  appId: string;
  files: { path: string; contents: string }[];
}

export interface ExportResult {
  url: string;
  fullName: string;
  defaultBranch: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Creates a repository and pushes the app as one commit on its default
 * branch, using the Git Data API (one tree with inline contents).
 */
export async function exportToGitHub(
  session: GitHubSession,
  input: ExportInput,
  doFetch: Fetch = fetch,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<ExportResult> {
  if (!REPO_NAME.test(input.repo)) throw new GitHubError("That is not a valid repository name", 400);
  if (input.private && !session.canPrivate) {
    throw new GitHubError("Sign in to GitHub again and allow private repositories", 403);
  }
  const call = <T>(method: string, path: string, body?: unknown) =>
    api<T>(session.token, method, path, body, doFetch).then((r) => r.data);

  let repo: { full_name: string; html_url: string; default_branch: string };
  try {
    repo = await call("POST", "/user/repos", {
      name: input.repo,
      description: input.description.slice(0, 350),
      private: input.private,
      // auto_init creates the default branch, which the commit below replaces.
      auto_init: true,
      has_issues: true,
      has_wiki: false,
    });
  } catch (e) {
    if (e instanceof GitHubError && e.status === 422) {
      throw new GitHubError(`You already have a repository called ${input.repo}. Pick another name.`, 422);
    }
    throw e;
  }

  const branch = repo.default_branch || "main";
  const refPath = `/repos/${repo.full_name}/git/ref/heads/${encodeURIComponent(branch)}`;
  let head: string | undefined;
  // The initial commit can take a moment to appear on a brand new repository.
  for (let attempt = 0; attempt < 6 && !head; attempt++) {
    try {
      head = (await call<{ object: { sha: string } }>("GET", refPath)).object.sha;
    } catch {
      await wait(1000);
    }
  }
  if (!head) throw new GitHubError("GitHub created the repository but its branch is not ready yet. Try again in a minute.");

  const tree = await call<{ sha: string }>("POST", `/repos/${repo.full_name}/git/trees`, {
    tree: input.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.contents })),
  });
  const commit = await call<{ sha: string }>("POST", `/repos/${repo.full_name}/git/commits`, {
    message: `Generate ${input.appId} with Nächste`,
    tree: tree.sha,
    parents: [head],
  });
  await call("PATCH", `/repos/${repo.full_name}/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha });

  // Topics only help people find the app; failing here is not an error.
  await call("PUT", `/repos/${repo.full_name}/topics`, { names: ["nextcloud", "nextcloud-app", "naechste"] }).catch(() => {});

  return { url: repo.html_url, fullName: repo.full_name, defaultBranch: branch };
}
