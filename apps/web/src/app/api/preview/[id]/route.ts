import { jsonError } from "@/lib/http";
import { getSandbox, previewError } from "@/lib/sandbox";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/preview/:id
 * Returns: { previewId, appId, url, status: "booting" | "ready" | "expired", expiresAt }
 * A preview whose machine is gone reports "expired".
 */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    const preview = await getSandbox().getPreview(id);
    if (!preview) return Response.json({ previewId: id, status: "expired" });
    return Response.json(preview, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return previewError(e);
  }
}

/** DELETE /api/preview/:id destroys the preview's machine. */
export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    const destroyed = await getSandbox().destroyPreview(id);
    if (!destroyed) return jsonError(404, "No such preview");
    return new Response(null, { status: 204 });
  } catch (e) {
    return previewError(e);
  }
}
