/**
 * Browser helpers for this app's own API routes. Client-safe: no server
 * imports, types only from lib/types.
 */
import type {
  AppFile,
  AppSpec,
  CreatedPreview,
  GenerateEvent,
  GenerateResult,
  GenerateStage,
  PreviewState,
  Publishing,
} from "@/lib/types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly issues: string[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function fail(response: Response): Promise<never> {
  const data = (await response.json().catch(() => null)) as { error?: string; issues?: string[] } | null;
  const message =
    data?.error ??
    (response.status === 429 ? "Too many requests, please wait a few minutes." : `Request failed (${response.status})`);
  throw new ApiError(message, response.status, data?.issues ?? []);
}

async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) await fail(response);
  return (await response.json()) as T;
}

/** Drops empty publishing fields so the server's strict schema accepts them. */
export function cleanPublishing(publishing: Publishing): Publishing | undefined {
  const entries = Object.entries(publishing)
    .map(([k, v]) => [k, typeof v === "string" ? v.trim() : v] as const)
    .filter(([, v]) => typeof v === "string" && v.length > 0);
  return entries.length ? (Object.fromEntries(entries) as Publishing) : undefined;
}

/**
 * Generates an app from a prompt, changes one with an instruction, or
 * re-renders a spec, reading the progress stream. Calls `onStage` as each
 * stage starts.
 */
export async function generateApp(
  input: { prompt: string } | { spec: AppSpec } | { spec: AppSpec; instruction: string },
  options: { publishing?: Publishing; signal?: AbortSignal; onStage?: (stage: GenerateStage) => void } = {},
): Promise<GenerateResult> {
  const response = await fetch("/api/generate/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, publishing: options.publishing && cleanPublishing(options.publishing) }),
    signal: options.signal,
  });
  if (!response.ok || !response.body) await fail(response);

  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += value;
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const event = JSON.parse(line) as GenerateEvent;
      if (event.type === "stage") options.onStage?.(event.stage);
      else if (event.type === "error") throw new ApiError(event.error, event.status, event.issues ?? []);
      else return { spec: event.spec, files: event.files, usage: event.usage, appStore: event.appStore };
    }
    if (done) break;
  }
  throw new ApiError("The connection closed before the app was ready. Please try again.", 502);
}

export type AppPayload = { appId: string; files: AppFile[] };

export function createPreview(app: AppPayload): Promise<CreatedPreview> {
  return postJson<CreatedPreview>("/api/preview", app);
}

export async function getPreview(previewId: string): Promise<PreviewState> {
  const response = await fetch(`/api/preview/${encodeURIComponent(previewId)}`, { cache: "no-store" });
  if (!response.ok) await fail(response);
  return (await response.json()) as PreviewState;
}

export async function stopPreview(previewId: string): Promise<void> {
  const response = await fetch(`/api/preview/${encodeURIComponent(previewId)}`, { method: "DELETE" });
  if (!response.ok && response.status !== 404) await fail(response);
}

/** Downloads the app as an archive by handing the browser a blob URL. */
export async function downloadApp(app: AppPayload, format: "zip" | "tar.gz"): Promise<void> {
  const response = await fetch("/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...app, format }),
  });
  if (!response.ok) await fail(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${app.appId}.${format}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function isAppIdTaken(appId: string): Promise<boolean | null> {
  const response = await fetch(`/api/appstore/name?appId=${encodeURIComponent(appId)}`);
  if (!response.ok) return null;
  const data = (await response.json()) as { taken: boolean | null };
  return data.taken;
}

export interface GitHubSession {
  configured: boolean;
  connected: boolean;
  login?: string;
  canPrivate?: boolean;
}

export async function getGitHubSession(): Promise<GitHubSession> {
  const response = await fetch("/api/github/session", { cache: "no-store" });
  if (!response.ok) return { configured: false, connected: false };
  return (await response.json()) as GitHubSession;
}

export async function signOutOfGitHub(): Promise<void> {
  await fetch("/api/github/session", { method: "DELETE" });
}

export interface ExportResult {
  url: string;
  fullName: string;
  defaultBranch: string;
}

export function exportToGitHub(body: {
  repo: string;
  private: boolean;
  spec: AppSpec;
  publishing?: Publishing;
}): Promise<ExportResult> {
  return postJson<ExportResult>("/api/github/export", {
    ...body,
    publishing: body.publishing && cleanPublishing(body.publishing),
  });
}
