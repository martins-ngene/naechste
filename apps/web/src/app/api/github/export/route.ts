import { SpecError } from "@naechste/generator";
import { z } from "zod";
import { appInputSchema, publishingSchema, resolveApp } from "@/lib/app-input";
import {
  GitHubError,
  REPO_NAME,
  clearSessionCookie,
  exportToGitHub,
  githubConfig,
  readSession,
} from "@/lib/github";
import { checkRateLimit, isSameOrigin, jsonError, readJson } from "@/lib/http";
import { exportLimit } from "@/lib/limits";

export const maxDuration = 60;

const MAX_BODY_BYTES = 2 * 1024 * 1024;

const bodySchema = z.intersection(
  appInputSchema,
  z.object({
    repo: z.string().regex(REPO_NAME, "repo must be a GitHub repository name"),
    private: z.boolean().default(false),
    publishing: publishingSchema.optional(),
  }),
);

/**
 * POST /api/github/export
 * Body: { repo, private, spec, publishing? } (or appId and files instead of spec)
 * Creates github.com/<you>/<repo> and pushes the app as its first commit.
 * When a spec is sent, info.xml points its author, website and bug tracker
 * at the new repository. Returns { url, fullName, defaultBranch }.
 */
export async function POST(request: Request) {
  const config = githubConfig();
  if (!config) return jsonError(404, "GitHub export is not configured on this server");
  // The session cookie is the credential, so refuse requests from other sites.
  if (!isSameOrigin(request)) return jsonError(403, "Cross-site request refused");
  const limited = checkRateLimit(request, exportLimit);
  if (limited) return limited;

  const session = readSession(request, config);
  if (!session) return jsonError(401, "Sign in to GitHub first");

  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const body = bodySchema.safeParse(read.json);
  if (!body.success) {
    return jsonError(400, "Send a repository name and a spec (or appId with files)", {
      issues: body.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  }

  try {
    const repoUrl = `https://github.com/${session.login}/${body.data.repo}`;
    const app = resolveApp(
      "spec" in body.data
        ? {
            spec: body.data.spec,
            publishing: {
              authorName: session.name ?? session.login,
              ...body.data.publishing,
              repositoryUrl: repoUrl,
            },
          }
        : body.data,
    );
    const result = await exportToGitHub(session, {
      repo: body.data.repo,
      private: body.data.private,
      description: app.spec?.summary ?? `Nextcloud app ${app.appId}, generated with Nächste`,
      appId: app.appId,
      files: app.files,
    });
    return Response.json(result, { status: 201 });
  } catch (e) {
    if (e instanceof SpecError) return jsonError(422, "The app spec is invalid", { issues: e.issues });
    if (e instanceof GitHubError) {
      if (e.status === 401) {
        return Response.json(
          { error: "Your GitHub sign-in expired. Sign in again." },
          { status: 401, headers: { "Set-Cookie": clearSessionCookie(config) } },
        );
      }
      return jsonError(e.status, e.message);
    }
    console.error("[github] export failed", e);
    return jsonError(502, "The export to GitHub failed, please try again");
  }
}
