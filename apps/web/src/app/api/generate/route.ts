import {
  MAX_PROMPT_LENGTH,
  SpecError,
  parseAppSpec,
  promptToSpec,
  specToFiles,
  type AppSpec,
  type TokenUsage,
} from "@naechste/generator";
import { z } from "zod";
import { EnvError, getEnv } from "@/lib/env";
import { clientKey, createRateLimiter } from "@/lib/rate-limit";

export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;

const bodySchema = z.union([
  z.object({
    prompt: z.string().trim().min(10, "prompt must be at least 10 characters").max(MAX_PROMPT_LENGTH),
  }),
  // Re-render an edited spec without calling the model.
  z.object({ spec: z.unknown() }),
]);

// 5 generations per client per 10 minutes.
const rateLimit = createRateLimiter(5, 10 * 60 * 1000);

const error = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status });

/**
 * POST /api/generate
 * Body: { "prompt": "..." } or { "spec": AppSpec }
 * Returns: { spec, files: [{ path, contents }], usage }
 */
export async function POST(request: Request) {
  const limit = rateLimit(clientKey(request.headers));
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many requests, try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return error(413, "Request body is too large");

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return error(400, "Could not read the request body");
  }
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return error(413, "Request body is too large");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return error(400, "Body must be JSON");
  }
  const body = bodySchema.safeParse(json);
  if (!body.success) {
    return error(400, "Send either a prompt or a spec", {
      issues: body.error.issues.map((i) => i.message),
    });
  }

  try {
    let spec: AppSpec;
    let usage: TokenUsage | null = null;
    if ("prompt" in body.data) {
      const env = getEnv();
      const result = await promptToSpec(body.data.prompt, {
        apiKey: env.OPENAI_API_KEY,
        model: env.OPENAI_MODEL,
        signal: request.signal,
        logger: (message, data) => console.info(`[generate] ${message}`, data ?? ""),
      });
      spec = result.spec;
      usage = result.usage;
    } else {
      spec = parseAppSpec(body.data.spec);
    }
    const files = specToFiles(spec);
    return Response.json({ spec, files, usage });
  } catch (e) {
    if (e instanceof SpecError) {
      return error(422, "The app spec is invalid", { issues: e.issues });
    }
    if (e instanceof EnvError) {
      console.error(e.message);
      return error(500, "The server is missing configuration");
    }
    console.error("[generate] failed", e);
    return error(502, "Generation failed, please try again");
  }
}
