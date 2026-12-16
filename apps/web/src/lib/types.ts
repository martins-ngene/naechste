/**
 * Types shared by the API routes and the browser. Type-only imports, so the
 * generator itself never ends up in the client bundle.
 */
import type { AppSpec, AppStoreReport, TokenUsage } from "@naechste/generator";

export type { AppSpec, AppStoreReport, AppStoreCheck, EntitySpec, FieldSpec } from "@naechste/generator";

export interface AppFile {
  path: string;
  contents: string;
}

export type GenerateStage = "spec" | "edit" | "repair" | "render" | "check";

export interface GenerateResult {
  spec: AppSpec;
  files: AppFile[];
  usage: TokenUsage | null;
  appStore: AppStoreReport;
}

/** One line of the /api/generate/stream response. */
export type GenerateEvent =
  | { type: "stage"; stage: GenerateStage; at: number }
  | ({ type: "result" } & GenerateResult)
  | { type: "error"; status: number; error: string; issues?: string[] };

export interface Publishing {
  authorName?: string;
  authorEmail?: string;
  repositoryUrl?: string;
  version?: string;
}

export interface CreatedPreview {
  previewId: string;
  url: string;
  username: string;
  password: string;
  expiresAt: string;
}

export interface PreviewState {
  previewId: string;
  status: "booting" | "ready" | "expired";
  expiresAt?: string;
}
