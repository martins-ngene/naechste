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
