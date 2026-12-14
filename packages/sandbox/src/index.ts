/**
 * Fly Machines API client for throwaway Nextcloud sandboxes.
 * The real implementation lands in a later milestone.
 */

export interface SandboxConfig {
  apiToken: string;
  org: string;
  app: string;
  region: string;
  image: string;
  ttlMinutes: number;
}

export interface Sandbox {
  id: string;
  url: string;
  expiresAt: Date;
}

export async function createSandbox(_config: SandboxConfig): Promise<Sandbox> {
  throw new Error("createSandbox is not implemented yet");
}

export async function destroySandbox(
  _config: SandboxConfig,
  _id: string,
): Promise<void> {
  throw new Error("destroySandbox is not implemented yet");
}
