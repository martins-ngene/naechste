import { SpecError } from "@naechste/generator";
import { createTarGz, createZip } from "@naechste/sandbox";
import { z } from "zod";
import { appInputSchema, resolveApp } from "@/lib/app-input";
import { checkRateLimit, jsonError, readJson } from "@/lib/http";
import { downloadLimit } from "@/lib/limits";

export const maxDuration = 30;

const MAX_BODY_BYTES = 2 * 1024 * 1024;

const bodySchema = z.intersection(
  appInputSchema,
  z.object({ format: z.enum(["zip", "tar.gz"]).default("zip") }),
);

/**
 * POST /api/download
 * Body: { "spec", "publishing"? } or { "appId", "files" }, plus "format": "zip" | "tar.gz"
 * Returns the app as an archive with one top folder named after the app id,
 * the layout Nextcloud and the App Store expect. The .tar.gz is the file to
 * sign and upload to the App Store.
 */
export async function POST(request: Request) {
  const limited = checkRateLimit(request, downloadLimit);
  if (limited) return limited;

  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const body = bodySchema.safeParse(read.json);
  if (!body.success) {
    return jsonError(400, "Send a spec or an appId with files, and a format", {
      issues: body.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  }

  try {
    const { appId, files } = resolveApp(body.data);
    const entries = files.map((f) => ({ path: `${appId}/${f.path}`, contents: f.contents }));
    const zip = body.data.format === "zip";
    const archive = zip ? createZip(entries) : createTarGz(entries);
    return new Response(new Uint8Array(archive), {
      headers: {
        "Content-Type": zip ? "application/zip" : "application/gzip",
        "Content-Disposition": `attachment; filename="${appId}.${body.data.format}"`,
        "Content-Length": String(archive.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof SpecError) return jsonError(422, "The app spec is invalid", { issues: e.issues });
    if (e instanceof Error && e.message.startsWith("unsafe path")) return jsonError(400, e.message);
    console.error("[download] failed", e);
    return jsonError(500, "Could not build the archive");
  }
}
