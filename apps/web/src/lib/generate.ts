import "server-only";
import {
  MAX_PROMPT_LENGTH,
  checkForAppStore,
  promptToSpec,
  type TokenUsage,
} from "@naechste/generator";
import { z } from "zod";
import { publishingSchema, resolveApp } from "@/lib/app-input";
import { getEnv } from "@/lib/env";
import type { GenerateResult, GenerateStage } from "@/lib/types";

export const generateBodySchema = z.union([
  z.object({
    prompt: z.string().trim().min(10, "prompt must be at least 10 characters").max(MAX_PROMPT_LENGTH),
    publishing: publishingSchema.optional(),
  }),
  // Re-render an edited spec without calling the model.
  z.object({ spec: z.unknown(), publishing: publishingSchema.optional() }),
]);

export type GenerateBody = z.infer<typeof generateBodySchema>;


/**
 * Prompt (or spec) -> spec -> files -> App Store pre-checks.
 * `onStage` is called as each stage starts, for progress reporting.
 */
export async function generate(
  body: GenerateBody,
  { signal, onStage = () => {} }: { signal?: AbortSignal; onStage?: (stage: GenerateStage) => void } = {},
): Promise<GenerateResult> {
  let spec: unknown;
  let usage: TokenUsage | null = null;
  if ("prompt" in body) {
    const env = getEnv();
    onStage("spec");
    const result = await promptToSpec(body.prompt, {
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL,
      signal,
      logger: (message, data) => {
        console.info(`[generate] ${message}`, data ?? "");
        if (message.startsWith("spec failed validation")) onStage("repair");
      },
    });
    spec = result.spec;
    usage = result.usage;
  } else {
    spec = body.spec;
  }

  onStage("render");
  const app = resolveApp({ spec, publishing: body.publishing });
  onStage("check");
  return { spec: app.spec!, files: app.files, usage, appStore: checkForAppStore(app.files) };
}
