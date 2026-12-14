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
import { checkRateLimit, jsonError as error, readJson } from "@/lib/http";
import { createRateLimiter } from "@/lib/rate-limit";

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

/**
 * POST /api/generate
 * Body: { "prompt": "..." } or { "spec": AppSpec }
 * Returns: { spec, files: [{ path, contents }], usage }
 */
export async function POST(request: Request) {
  const limited = checkRateLimit(request, rateLimit);
  if (limited) return limited;

  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const json = read.json;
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
