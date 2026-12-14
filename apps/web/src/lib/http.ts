import { clientKey } from "@/lib/rate-limit";

export const jsonError = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status });

export type RateLimiter = (key: string) => { allowed: boolean; retryAfter: number };

/** Returns a 429 response when the client is over the limit, otherwise null. */
export function checkRateLimit(request: Request, limiter: RateLimiter): Response | null {
  const limit = limiter(clientKey(request.headers));
  if (limit.allowed) return null;
  return Response.json(
    { error: "Too many requests, try again later." },
    { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
  );
}

/** Reads a JSON body of at most `maxBytes`, or returns the error response. */
export async function readJson(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; json: unknown } | { ok: false; response: Response }> {
  const tooLarge = () => ({ ok: false as const, response: jsonError(413, "Request body is too large") });
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return tooLarge();

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return { ok: false, response: jsonError(400, "Could not read the request body") };
  }
  if (Buffer.byteLength(raw) > maxBytes) return tooLarge();

  try {
    return { ok: true, json: JSON.parse(raw) };
  } catch {
    return { ok: false, response: jsonError(400, "Body must be JSON") };
  }
}

/**
 * True when the request comes from this site. Browsers always send Origin
 * on cross-site POST and DELETE requests, so routes that act on a session
 * cookie use this as their CSRF check.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set([new URL(request.url).origin]);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  if (host) allowed.add(`${proto}://${host}`);
  if (process.env.NEXT_PUBLIC_APP_URL) allowed.add(new URL(process.env.NEXT_PUBLIC_APP_URL).origin);
  return allowed.has(origin);
}
