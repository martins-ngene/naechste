import { connection } from "next/server";
import { clearSessionCookie, githubConfig, readSession } from "@/lib/github";
import { isSameOrigin, jsonError } from "@/lib/http";

/**
 * GET /api/github/session
 * Returns { configured, connected, login?, canPrivate? }.
 */
export async function GET(request: Request) {
  // Per request: never prerendered at build time.
  await connection();
  const config = githubConfig();
  if (!config) return Response.json({ configured: false, connected: false });
  const session = readSession(request, config);
  return Response.json(
    session
      ? { configured: true, connected: true, login: session.login, canPrivate: session.canPrivate }
      : { configured: true, connected: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** DELETE /api/github/session signs out of GitHub (forgets the token). */
export async function DELETE(request: Request) {
  const config = githubConfig();
  if (!config) return new Response(null, { status: 204 });
  if (!isSameOrigin(request)) return jsonError(403, "Cross-site request refused");
  return new Response(null, { status: 204, headers: { "Set-Cookie": clearSessionCookie(config) } });
}
