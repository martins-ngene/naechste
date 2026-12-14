import "server-only";
import { SpecError } from "@naechste/generator";
import { SandboxError, createSandboxClient, type SandboxClient } from "@naechste/sandbox";
import { EnvError, getEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";

let client: SandboxClient | undefined;

/** The preview client, configured from the environment on first use. */
export function getSandbox(): SandboxClient {
  if (!client) {
    const env = getEnv();
    client = createSandboxClient({
      apiToken: env.FLY_API_TOKEN,
      app: env.FLY_SANDBOX_APP,
      region: env.FLY_REGION,
      image: env.SANDBOX_IMAGE,
      ttlMinutes: env.SANDBOX_TTL_MINUTES,
      maxPreviews: env.SANDBOX_MAX_PREVIEWS,
    });
  }
  return client;
}

/** Maps errors from the preview routes to responses. */
export function previewError(e: unknown): Response {
  if (e instanceof SpecError) return jsonError(422, "The app spec is invalid", { issues: e.issues });
  if (e instanceof EnvError) {
    console.error(e.message);
    return jsonError(500, "The server is missing configuration");
  }
  if (e instanceof SandboxError && e.status < 500) return jsonError(e.status, e.message);
  console.error("[preview] failed", e);
  return jsonError(502, "The preview service failed, please try again");
}
