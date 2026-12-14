import "server-only";
import { z } from "zod";

/**
 * Server-side environment.
 *
 * Validation is lazy: nothing is checked at import or build time, only the
 * first time `getEnv()` is called from a request. A missing or invalid
 * variable throws an error that names every offending key.
 */

const required = z.string({ error: "is required" }).trim().min(1, "is required");
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const envSchema = z.object({
  // AI generation
  OPENAI_API_KEY: required,
  OPENAI_MODEL: z.string().trim().min(1).default("gpt-4.1"),

  // Fly.io sandbox
  FLY_API_TOKEN: required,
  FLY_ORG: z.string().trim().min(1).default("personal"),
  FLY_SANDBOX_APP: z.string().trim().min(1).default("naechste-sandbox"),
  FLY_REGION: z.string().trim().min(1).default("fra"),
  SANDBOX_NEXTCLOUD_IMAGE: z.string().trim().min(1).default("nextcloud:stable"),
  SANDBOX_ADMIN_USER: z.string().trim().min(1).default("admin"),
  SANDBOX_ADMIN_PASSWORD: required,
  SANDBOX_TTL_MINUTES: z.coerce.number().int().positive().default(30),

  // Web app
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),

  // Connector
  CONNECTOR_SHARED_SECRET: required,

  // GitHub export (later milestone)
  GITHUB_CLIENT_ID: optional,
  GITHUB_CLIENT_SECRET: optional,
});

export type Env = z.infer<typeof envSchema>;

export class EnvError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(
      [
        "Invalid environment configuration:",
        ...issues.map((issue) => `  - ${issue}`),
        "Copy .env.example to .env and fill in the missing values.",
      ].join("\n"),
    );
    this.name = "EnvError";
    this.issues = issues;
  }
}

let cached: Env | undefined;

export function parseEnv(source: Record<string, string | undefined>): Env {
  // Treat empty strings as unset so defaults apply.
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== ""),
  );
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    throw new EnvError(
      result.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      ),
    );
  }
  return result.data;
}

export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
