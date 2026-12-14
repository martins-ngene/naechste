import { connection } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { clearStateCookie, completeSignIn, githubConfig, readState, sessionCookie } from "@/lib/github";
import { jsonError } from "@/lib/http";

const sameString = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** GET /api/github/callback: GitHub sends the browser back here after sign-in. */
export async function GET(request: Request) {
  // Per request: never prerendered at build time.
  await connection();
  const config = githubConfig();
  if (!config) return jsonError(404, "GitHub export is not configured on this server");

  const params = new URL(request.url).searchParams;
  const back = (result: string, cookies: string[]) => {
    const headers = new Headers({ Location: `${config.appUrl}/?github=${result}` });
    for (const cookie of cookies) headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 302, headers });
  };

  const code = params.get("code");
  const state = params.get("state") ?? "";
  const expected = readState(request) ?? "";
  if (!code || !expected || !sameString(state, expected)) {
    return back("failed", [clearStateCookie(config)]);
  }

  try {
    const session = await completeSignIn(config, code);
    return back("connected", [clearStateCookie(config), sessionCookie(session, config)]);
  } catch (e) {
    console.error("[github] sign-in failed", e);
    return back("failed", [clearStateCookie(config)]);
  }
}
