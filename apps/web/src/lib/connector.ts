/**
 * Browser client for the Nächste connector app (nextcloud-app/naechste_connector).
 *
 * Runs in the browser on purpose: the request goes straight from the user's
 * browser to their Nextcloud, so it also reaches a Nextcloud on a private
 * network, and the connector key never touches this server.
 */

export interface ConnectorTarget {
  /** Base URL of the Nextcloud, e.g. https://cloud.example.com */
  url: string;
  /** Connector key from the connector's admin settings. */
  key: string;
}

export interface ConnectorStatus {
  connector: string;
  nextcloud: string;
  apps: string[];
}

export interface InstallResult {
  appId: string;
  version: string;
  action: "installed" | "updated";
  url: string;
}

export class ConnectorError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
    this.name = "ConnectorError";
  }
}

const toHex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");

/** HMAC-SHA256 of "<timestamp>\n<nonce>\n<body>", as the connector checks it. */
export async function signRequest(key: string, timestamp: string, nonce: string, body: string): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(`${timestamp}\n${nonce}\n${body}`)));
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Normalises what people paste: trims, adds https:// (http:// for localhost), drops /index.php and trailing slashes. */
export function normaliseUrl(input: string): string {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) {
    // A local Nextcloud usually has no certificate.
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(url);
    url = `${local ? "http" : "https"}://${url}`;
  }
  const parsed = new URL(url);
  parsed.hash = "";
  parsed.search = "";
  parsed.pathname = parsed.pathname.replace(/\/index\.php(\/.*)?$/, "").replace(/\/+$/, "");
  return parsed.toString().replace(/\/+$/, "");
}

async function call<T>(target: ConnectorTarget, method: "GET" | "POST", path: string, body = ""): Promise<T> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomNonce();
  const signature = await signRequest(target.key.trim(), timestamp, nonce, body);
  let response: Response;
  try {
    response = await fetch(`${normaliseUrl(target.url)}/index.php/apps/naechste_connector/api/v1/${path}`, {
      method,
      headers: {
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        "X-Naechste-Timestamp": timestamp,
        "X-Naechste-Nonce": nonce,
        "X-Naechste-Signature": signature,
      },
      body: method === "POST" ? body : undefined,
      credentials: "omit",
      mode: "cors",
    });
  } catch {
    throw new ConnectorError(
      "Could not reach the connector. Check the URL, that the Nächste Connector app is enabled, and that this browser can open your Nextcloud.",
    );
  }
  const data = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || !data) {
    const message =
      response.status === 404
        ? "The Nächste Connector app is not enabled on this Nextcloud."
        : data?.message ?? `The connector answered ${response.status}.`;
    throw new ConnectorError(message, response.status);
  }
  return data;
}

/** Checks the URL and key without installing anything. */
export function testConnection(target: ConnectorTarget): Promise<ConnectorStatus> {
  return call<ConnectorStatus>(target, "GET", "status");
}

export function installApp(
  target: ConnectorTarget,
  app: { appId: string; files: { path: string; contents: string }[] },
): Promise<InstallResult> {
  return call<InstallResult>(target, "POST", "install", JSON.stringify({ appId: app.appId, files: app.files }));
}
