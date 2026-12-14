import { parseAppSpec, specToFiles } from "@naechste/generator";
import type { ArchiveFile } from "@naechste/sandbox";
import { z } from "zod";
import { checkRateLimit, jsonError, readJson } from "@/lib/http";
import { createRateLimiter } from "@/lib/rate-limit";
import { getSandbox, previewError } from "@/lib/sandbox";

export const maxDuration = 30;

// A generated app with its prebuilt frontend is well under 1 MB.
const MAX_BODY_BYTES = 2 * 1024 * 1024;

const bodySchema = z.union([
  z.object({ spec: z.unknown() }),
  z.object({
    appId: z.string().regex(/^[a-z][a-z0-9_]{2,62}$/, "appId must be a Nextcloud app id"),
    files: z
      .array(z.object({ path: z.string().min(1).max(255), contents: z.string() }))
      .min(1)
      .max(500),
  }),
]);

// 3 previews per client per 10 minutes.
const rateLimit = createRateLimiter(3, 10 * 60 * 1000);

/**
 * POST /api/preview
 * Body: { "spec": AppSpec } or { "appId": "...", "files": [{ path, contents }] }
 * Starts a throwaway Nextcloud with the app installed.
 * Returns: { previewId, url, username, password, expiresAt }
 */
export async function POST(request: Request) {
  const limited = checkRateLimit(request, rateLimit);
  if (limited) return limited;

  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const body = bodySchema.safeParse(read.json);
  if (!body.success) {
    return jsonError(400, "Send either a spec or an appId with files", {
      issues: body.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  }

  try {
    let appId: string;
    let files: ArchiveFile[];
    if ("spec" in body.data) {
      const spec = parseAppSpec(body.data.spec);
      appId = spec.appId;
      files = specToFiles(spec);
    } else {
      appId = body.data.appId;
      files = body.data.files;
    }
    const preview = await getSandbox().createPreview({ appId, files });
    return Response.json(preview, { status: 201 });
  } catch (e) {
    return previewError(e);
  }
}
