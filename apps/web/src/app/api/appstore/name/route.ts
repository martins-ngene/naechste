import { connection } from "next/server";
import { APP_ID } from "@/lib/app-input";
import { jsonError } from "@/lib/http";

/**
 * GET /api/appstore/name?appId=leave_desk
 * Returns { appId, taken: boolean | null }: whether the App Store already
 * lists an app with this id (null when the App Store could not be reached).
 */
export async function GET(request: Request) {
  // Per request: never prerendered at build time.
  await connection();
  const appId = new URL(request.url).searchParams.get("appId") ?? "";
  if (!APP_ID.test(appId)) return jsonError(400, "appId must be a Nextcloud app id");

  let taken: boolean | null = null;
  try {
    const response = await fetch(`https://apps.nextcloud.com/apps/${appId}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    await response.body?.cancel();
    if (response.status === 200) taken = true;
    else if (response.status === 404) taken = false;
  } catch {
    taken = null;
  }
  return Response.json({ appId, taken }, { headers: { "Cache-Control": "public, max-age=600" } });
}
