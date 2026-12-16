import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { exportToGitHub, GitHubError } = await import("./github");

const session = { token: "gho_test", login: "ada", name: "Ada", canPrivate: false };

function fakeGitHub(options: { repoExists?: boolean; refMisses?: number } = {}) {
  const calls: { method: string; path: string; body: Record<string, unknown> | undefined }[] = [];
  let misses = options.refMisses ?? 0;
  const fakeFetch = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname, body });
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
    if (method === "POST" && url.pathname === "/user/repos") {
      if (options.repoExists) return json(422, { message: "Repository creation failed." });
      return json(201, { full_name: "ada/leave_desk", html_url: "https://github.com/ada/leave_desk", default_branch: "main" });
    }
    if (method === "GET" && url.pathname === "/repos/ada/leave_desk/git/ref/heads/main") {
      if (misses-- > 0) return json(404, { message: "Not Found" });
      return json(200, { object: { sha: "init" } });
    }
    if (method === "POST" && url.pathname.endsWith("/git/trees")) return json(201, { sha: "tree1" });
    if (method === "POST" && url.pathname.endsWith("/git/commits")) return json(201, { sha: "commit1" });
    if (method === "PATCH" && url.pathname.endsWith("/git/refs/heads/main")) return json(200, {});
    if (method === "PUT" && url.pathname.endsWith("/topics")) return json(200, {});
    return json(404, { message: "unexpected" });
  }) as typeof globalThis.fetch;
  return { fetch: fakeFetch, calls };
}

const input = {
  repo: "leave_desk",
  private: false,
  description: "Leave requests",
  appId: "leave_desk",
  files: [
    { path: "appinfo/info.xml", contents: "<info/>" },
    { path: "README.md", contents: "# Leave Desk" },
  ],
};

describe("exportToGitHub", () => {
  it("creates the repo and pushes one commit with every file", async () => {
    const gh = fakeGitHub({ refMisses: 1 });
    const result = await exportToGitHub(session, input, gh.fetch, async () => {});
    expect(result).toEqual({ url: "https://github.com/ada/leave_desk", fullName: "ada/leave_desk", defaultBranch: "main" });

    const tree = gh.calls.find((c) => c.path.endsWith("/git/trees"))!;
    expect(tree.body?.tree).toEqual([
      { path: "appinfo/info.xml", mode: "100644", type: "blob", content: "<info/>" },
      { path: "README.md", mode: "100644", type: "blob", content: "# Leave Desk" },
    ]);
    expect(gh.calls.find((c) => c.path.endsWith("/git/commits"))!.body).toMatchObject({ tree: "tree1", parents: ["init"] });
    expect(gh.calls.find((c) => c.method === "PATCH")!.body).toEqual({ sha: "commit1" });
  });

  it("explains a taken repository name", async () => {
    const gh = fakeGitHub({ repoExists: true });
    await expect(exportToGitHub(session, input, gh.fetch)).rejects.toThrow("already have a repository called leave_desk");
  });

  it("refuses private repos without the repo scope, and bad names", async () => {
    const gh = fakeGitHub();
    await expect(exportToGitHub(session, { ...input, private: true }, gh.fetch)).rejects.toBeInstanceOf(GitHubError);
    await expect(exportToGitHub(session, { ...input, repo: ".." }, gh.fetch)).rejects.toThrow("not a valid repository name");
    expect(gh.calls).toHaveLength(0);
  });
});
