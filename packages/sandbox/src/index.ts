/**
 * Runs throwaway Nextcloud previews as Fly Machines.
 *
 * Every preview is one Machine of a single Fly app (FLY_SANDBOX_APP), built
 * from the image in ../image. The generated app travels in the Machine
 * config as a base64 tar.gz file, so no storage or build step is needed.
 * Browsers reach their machine through https://<app>.fly.dev/p/<previewId>,
 * which sets a cookie that the image turns into a fly-replay header.
 */
import { randomBytes } from "node:crypto";
import { createTarGz, type ArchiveFile } from "./tar.js";

export { createTarGz, type ArchiveFile } from "./tar.js";
export { createZip } from "./zip.js";

export interface SandboxOptions {
  /** Fly API token with access to `app` (a deploy token is enough). */
  apiToken: string;
  /** The Fly app that holds every preview machine. */
  app: string;
  /** Image with Nextcloud preinstalled, e.g. registry.fly.io/naechste-sandbox:nc35. */
  image: string;
  region?: string;
  ttlMinutes?: number;
  /** Most previews running at once. */
  maxPreviews?: number;
  /** Largest compressed app archive, in bytes. */
  maxArchiveBytes?: number;
  apiUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

export type PreviewStatus = "booting" | "ready" | "expired";

export interface Preview {
  previewId: string;
  appId: string;
  url: string;
  status: PreviewStatus;
  expiresAt: string;
}

export interface CreatedPreview {
  previewId: string;
  url: string;
  username: string;
  password: string;
  expiresAt: string;
}

export interface CreatePreviewInput {
  appId: string;
  files: readonly ArchiveFile[];
}

export class SandboxError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message);
    this.name = "SandboxError";
  }
}

/** Thrown when `maxPreviews` previews are already running. */
export class PreviewLimitError extends SandboxError {
  constructor(readonly limit: number) {
    super(`All ${limit} preview slots are in use. Try again in a few minutes.`, 429);
    this.name = "PreviewLimitError";
  }
}

export class FlyApiError extends SandboxError {
  constructor(readonly method: string, readonly path: string, readonly flyStatus: number, readonly body: string) {
    super(`Fly API ${method} ${path} failed with ${flyStatus}: ${body.slice(0, 300)}`, 502);
    this.name = "FlyApiError";
  }
}

const ADMIN_USER = "admin";
const APP_ID_PATTERN = /^[a-z][a-z0-9_]{2,62}$/;
const META_PREVIEW = "naechste_preview";
const META_APP_ID = "naechste_app_id";
const META_EXPIRES_AT = "naechste_expires_at";
const ACTIVE_STATES = new Set(["created", "starting", "started", "replacing", "updating"]);
const GONE_STATES = new Set(["destroying", "destroyed"]);

interface FlyCheck {
  name: string;
  status: string;
}

interface FlyMachine {
  id: string;
  state: string;
  created_at?: string;
  checks?: FlyCheck[];
  config?: { metadata?: Record<string, string> };
}

export function randomPassword(): string {
  return randomBytes(18).toString("base64url");
}

export function createSandboxClient(options: SandboxOptions) {
  const {
    apiToken,
    app,
    image,
    region = "fra",
    ttlMinutes = 30,
    maxPreviews = 3,
    maxArchiveBytes = 1024 * 1024,
    apiUrl = "https://api.machines.dev/v1",
    now = () => new Date(),
  } = options;
  const doFetch = options.fetch ?? fetch;
  const host = `${app}.fly.dev`;
  const authorization = /^(FlyV1|Bearer) /.test(apiToken) ? apiToken : `Bearer ${apiToken}`;

  async function api<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T | null }> {
    const response = await doFetch(`${apiUrl}/apps/${app}${path}`, {
      method,
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (response.status === 404) return { status: 404, data: null };
    if (!response.ok) throw new FlyApiError(method, path, response.status, text);
    return { status: response.status, data: text ? (JSON.parse(text) as T) : null };
  }

  function previewUrl(id: string): string {
    return `https://${host}/p/${id}`;
  }

  function expiresAtOf(machine: FlyMachine): Date {
    const stored = machine.config?.metadata?.[META_EXPIRES_AT];
    if (stored) return new Date(stored);
    const created = machine.created_at ? new Date(machine.created_at) : now();
    return new Date(created.getTime() + ttlMinutes * 60_000);
  }

  function isPreview(machine: FlyMachine): boolean {
    return machine.config?.metadata?.[META_PREVIEW] === "1";
  }

  function statusOf(machine: FlyMachine): PreviewStatus {
    if (!ACTIVE_STATES.has(machine.state) || expiresAtOf(machine) <= now()) return "expired";
    const checks = machine.checks ?? [];
    const ready = machine.state === "started" && checks.length > 0 && checks.every((c) => c.status === "passing");
    return ready ? "ready" : "booting";
  }

  function toPreview(machine: FlyMachine): Preview {
    return {
      previewId: machine.id,
      appId: machine.config?.metadata?.[META_APP_ID] ?? "",
      url: previewUrl(machine.id),
      status: statusOf(machine),
      expiresAt: expiresAtOf(machine).toISOString(),
    };
  }

  async function listMachines(): Promise<FlyMachine[]> {
    const { data } = await api<FlyMachine[]>("GET", `/machines?metadata.${META_PREVIEW}=1`);
    return (data ?? []).filter(isPreview);
  }

  /** Lists previews that still exist on Fly, expired ones included. */
  async function listPreviews(): Promise<Preview[]> {
    return (await listMachines()).map(toPreview);
  }

  /** Returns the preview, or null when the machine is gone. */
  async function getPreview(previewId: string): Promise<Preview | null> {
    if (!/^[0-9a-f]{8,32}$/.test(previewId)) return null;
    const { data } = await api<FlyMachine>("GET", `/machines/${previewId}`);
    return data && isPreview(data) ? toPreview(data) : null;
  }

  /** Destroys a preview. Returns false when it no longer existed. */
  async function destroyPreview(previewId: string): Promise<boolean> {
    if (!/^[0-9a-f]{8,32}$/.test(previewId)) return false;
    const machine = await api<FlyMachine>("GET", `/machines/${previewId}`);
    // Fly keeps returning destroyed machines for a while.
    if (!machine.data || !isPreview(machine.data) || GONE_STATES.has(machine.data.state)) return false;
    const { status } = await api("DELETE", `/machines/${previewId}?force=true`);
    return status !== 404;
  }

  /** Destroys every preview past its TTL or no longer running. */
  async function cleanupExpired(): Promise<string[]> {
    const destroyed: string[] = [];
    for (const machine of await listMachines()) {
      if (statusOf(machine) === "expired" && !GONE_STATES.has(machine.state)) {
        await api("DELETE", `/machines/${machine.id}?force=true`);
        destroyed.push(machine.id);
      }
    }
    return destroyed;
  }

  async function createPreview({ appId, files }: CreatePreviewInput): Promise<CreatedPreview> {
    if (!APP_ID_PATTERN.test(appId)) throw new SandboxError(`invalid app id: ${appId}`, 400);
    if (files.length === 0) throw new SandboxError("the app has no files", 400);

    let archive: Buffer;
    try {
      archive = createTarGz(files);
    } catch (error) {
      throw new SandboxError((error as Error).message, 400);
    }
    if (archive.length > maxArchiveBytes) {
      throw new SandboxError(`the app is too large to preview (${archive.length} bytes compressed)`, 413);
    }

    await cleanupExpired();
    const running = (await listMachines()).filter((m) => statusOf(m) !== "expired");
    if (running.length >= maxPreviews) throw new PreviewLimitError(maxPreviews);

    const password = randomPassword();
    const expiresAt = new Date(now().getTime() + ttlMinutes * 60_000);
    const { data } = await api<FlyMachine>("POST", "/machines", {
      region,
      config: {
        image,
        guest: { cpu_kind: "shared", cpus: 1, memory_mb: 1024 },
        env: {
          NAECHSTE_ADMIN_PASSWORD: password,
          NAECHSTE_PUBLIC_HOST: host,
          NAECHSTE_APP_ID: appId,
          NAECHSTE_TTL_MINUTES: String(ttlMinutes),
        },
        files: [{ guest_path: "/naechste/app.tar.gz", raw_value: archive.toString("base64") }],
        services: [
          {
            protocol: "tcp",
            internal_port: 80,
            autostart: false,
            autostop: "off",
            ports: [
              { port: 443, handlers: ["tls", "http"] },
              { port: 80, handlers: ["http"], force_https: true },
            ],
          },
        ],
        checks: {
          http: { type: "http", port: 80, path: "/robots.txt", interval: "5s", timeout: "4s", grace_period: "5s" },
        },
        auto_destroy: true,
        restart: { policy: "no" },
        metadata: {
          [META_PREVIEW]: "1",
          [META_APP_ID]: appId,
          [META_EXPIRES_AT]: expiresAt.toISOString(),
        },
      },
    });
    if (!data?.id) throw new SandboxError("Fly did not return a machine id", 502);

    return {
      previewId: data.id,
      url: previewUrl(data.id),
      username: ADMIN_USER,
      password,
      expiresAt: expiresAt.toISOString(),
    };
  }

  return { createPreview, getPreview, destroyPreview, listPreviews, cleanupExpired };
}

export type SandboxClient = ReturnType<typeof createSandboxClient>;
