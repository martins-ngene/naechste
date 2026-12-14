import { connection } from "next/server";
import { randomBytes } from "node:crypto";
import { EnvError } from "@/lib/env";
import { authorizeUrl, githubConfig, stateCookie } from "@/lib/github";
import { jsonError } from "@/lib/http";

/**
 * GET /api/github/login?private=1
 * Redirects to GitHub's sign-in. "private=1" asks for the "repo" scope,
 * which private repositories need; otherwise only "public_repo".
 */
export async function GET(request: Request) {
  // Per request: never prerendered at build time.
  await connection();
  let config;
  try {
    config = githubConfig();
  } catch (e) {
    if (e instanceof EnvError) return jsonError(500, "The server is missing configuration");
    throw e;
  }
  if (!config) return jsonError(404, "GitHub export is not configured on this server");

  const state = randomBytes(24).toString("base64url");
  const wantPrivate = new URL(request.url).searchParams.get("private") === "1";
  return new Response(null, {
    status: 302,
    headers: { Location: authorizeUrl(config, state, wantPrivate), "Set-Cookie": stateCookie(state, config) },
  });
}
