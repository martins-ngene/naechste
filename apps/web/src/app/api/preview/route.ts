import { appInputSchema, resolveApp } from "@/lib/app-input";
import { checkRateLimit, jsonError, readJson } from "@/lib/http";
import { previewLimit } from "@/lib/limits";
import { getSandbox, previewError } from "@/lib/sandbox";

export const maxDuration = 30;

// A generated app with its prebuilt frontend is well under 1 MB.
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/**
 * POST /api/preview
 * Body: { "spec": AppSpec, "publishing"?: {...} } or { "appId": "...", "files": [{ path, contents }] }
 * Starts a throwaway Nextcloud with the app installed.
 * Returns: { previewId, url, username, password, expiresAt }
 */
export async function POST(request: Request) {
  const limited = checkRateLimit(request, previewLimit);
  if (limited) return limited;

  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const body = appInputSchema.safeParse(read.json);
  if (!body.success) {
    return jsonError(400, "Send either a spec or an appId with files", {
      issues: body.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  }

  try {
    const { appId, files } = resolveApp(body.data);
    const preview = await getSandbox().createPreview({ appId, files });
    return Response.json(preview, { status: 201 });
  } catch (e) {
    return previewError(e);
  }
}
