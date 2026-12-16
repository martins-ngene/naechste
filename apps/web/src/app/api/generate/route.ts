import { SpecError } from "@naechste/generator";
import { EnvError } from "@/lib/env";
import { generate, generateBodySchema } from "@/lib/generate";
import { checkRateLimit, jsonError as error, readJson } from "@/lib/http";
import { generateLimit, rerenderLimit } from "@/lib/limits";

export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;

/**
 * POST /api/generate
 * Body: { "prompt": "..." } or { "spec": AppSpec }, both with optional
 * "publishing": { authorName, authorEmail, repositoryUrl, version }
 * Returns: { spec, files: [{ path, contents }], usage, appStore }
 *
 * The web UI uses /api/generate/stream, which reports progress as it goes.
 */
export async function POST(request: Request) {
  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const body = generateBodySchema.safeParse(read.json);
  if (!body.success) {
    return error(400, "Send either a prompt or a spec", {
      issues: body.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    });
  }
  // Only prompts call the model; re-rendering a spec is cheap.
  const limited = checkRateLimit(request, "prompt" in body.data ? generateLimit : rerenderLimit);
  if (limited) return limited;

  try {
    return Response.json(await generate(body.data, { signal: request.signal }));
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
