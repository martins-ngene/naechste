import "server-only";
import {
  MAX_INSTRUCTION_LENGTH,
  MAX_PROMPT_LENGTH,
  checkForAppStore,
  editSpec,
  parseAppSpec,
  promptToSpec,
  type TokenUsage,
} from "@naechste/generator";
import { z } from "zod";
import { publishingSchema, resolveApp } from "@/lib/app-input";
import { getEnv } from "@/lib/env";
import type { GenerateResult, GenerateStage } from "@/lib/types";

export const generateBodySchema = z.union([
  // Change an existing app with a sentence.
  z.object({
    spec: z.unknown(),
    instruction: z.string().trim().min(3, "instruction must be at least 3 characters").max(MAX_INSTRUCTION_LENGTH),
    publishing: publishingSchema.optional(),
  }),
  z.object({
    prompt: z.string().trim().min(10, "prompt must be at least 10 characters").max(MAX_PROMPT_LENGTH),
    publishing: publishingSchema.optional(),
  }),
  // Re-render an edited spec without calling the model. Strict, so a change
  // request with an invalid instruction fails instead of re-rendering.
  z.object({ spec: z.unknown(), publishing: publishingSchema.optional() }).strict(),
]);

export type GenerateBody = z.infer<typeof generateBodySchema>;

/** Whether this body calls the model (and so counts against the generate limit). */
export function callsModel(body: GenerateBody): boolean {
  return "prompt" in body || "instruction" in body;
}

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
  if ("prompt" in body || "instruction" in body) {
    const env = getEnv();
    const options = {
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL,
      signal,
      logger: (message: string, data?: Record<string, unknown>) => {
        console.info(`[generate] ${message}`, data ?? "");
        if (message.startsWith("spec failed validation")) onStage("repair");
      },
    };
    let result;
    if ("instruction" in body) {
      // Validate before the model call so a broken spec costs nothing.
      const current = parseAppSpec(body.spec);
      onStage("edit");
      result = await editSpec(current, body.instruction, options);
    } else {
      onStage("spec");
      result = await promptToSpec(body.prompt, options);
    }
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
