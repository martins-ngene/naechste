import { SpecError } from "@naechste/generator";
import { EnvError } from "@/lib/env";
import { callsModel, generate, generateBodySchema } from "@/lib/generate";
import { checkRateLimit, jsonError, readJson } from "@/lib/http";
import { generateLimit, rerenderLimit } from "@/lib/limits";
import type { GenerateEvent } from "@/lib/types";

export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;

/**
 * POST /api/generate/stream
 * Same body as /api/generate. Answers with newline-delimited JSON: one
 * {"type":"stage"} line as each stage starts (spec or edit, repair, render,
 * check),
 * then a single {"type":"result"} or {"type":"error"} line.
 * Errors found before work starts (rate limit, bad body) are plain JSON.
 */
export async function POST(request: Request) {
  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const body = generateBodySchema.safeParse(read.json);
  if (!body.success) {
    return jsonError(400, "Send a prompt, a spec, or a spec with an instruction", {
      issues: body.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    });
  }
  // Prompts and change requests call the model; re-rendering a spec is cheap.
  const limited = checkRateLimit(request, callsModel(body.data) ? generateLimit : rerenderLimit);
  if (limited) return limited;

  const started = Date.now();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: GenerateEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          // The client went away.
        }
      };
      try {
        const result = await generate(body.data, {
          signal: request.signal,
          onStage: (stage) => send({ type: "stage", stage, at: Date.now() - started }),
        });
        send({ type: "result", ...result });
      } catch (e) {
        if (e instanceof SpecError) {
          send({ type: "error", status: 422, error: "The app spec is invalid", issues: e.issues });
        } else if (e instanceof EnvError) {
          console.error(e.message);
          send({ type: "error", status: 500, error: "The server is missing configuration" });
        } else if (request.signal.aborted) {
          // Cancelled by the client; nobody is listening.
        } else {
          console.error("[generate] failed", e);
          send({ type: "error", status: 502, error: "Generation failed, please try again" });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // Stop proxies from buffering the progress lines.
      "X-Accel-Buffering": "no",
    },
  });
}
