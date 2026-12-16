"use client";

import { useState } from "react";
import type { AppPayload } from "@/lib/client-api";
import { ConnectorError, installApp, normaliseUrl, testConnection, type ConnectorStatus, type InstallResult } from "@/lib/connector";
import { Button, ErrorNote, Field, Panel, inputClass } from "@/components/ui";

const STORAGE_KEY = "naechste.connector";
const CONNECTOR_DOCS = "https://github.com/martins-ngene/naechste/tree/main/nextcloud-app/naechste_connector";

function loadSaved(): { url?: string; key?: string } {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as { url?: string; key?: string } | null) ?? {};
  } catch {
    return {};
  }
}

/**
 * Installs the app into the user's own Nextcloud through the Nächste
 * connector. The request goes from this browser to their Nextcloud; the
 * key never reaches our server.
 */
export function InstallPanel({ app }: { app: AppPayload }) {
  // Rendered only in the browser after generation, so localStorage is safe here.
  const [saved] = useState(loadSaved);
  const [url, setUrl] = useState(saved.url ?? "");
  const [key, setKey] = useState(saved.key ?? "");
  const [remember, setRemember] = useState(Boolean(saved.key));
  const [busy, setBusy] = useState<"test" | "install" | null>(null);
  const [status, setStatus] = useState<ConnectorStatus | null>(null);
  const [result, setResult] = useState<InstallResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(remember ? { url, key } : { url }));
    } catch {
      // Storage may be disabled.
    }
  };

  const target = () => ({ url: normaliseUrl(url), key });

  const describe = (e: unknown) => {
    if (e instanceof ConnectorError) return e.message;
    if (e instanceof TypeError) return "That doesn't look like a Nextcloud address.";
    return "Something went wrong talking to your Nextcloud.";
  };

  const insecure =
    window.location.protocol === "https:" &&
    /^http:\/\//i.test(url.trim()) &&
    !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url.trim());

  return (
    <Panel
      title="Install to my Nextcloud"
      description={
        <>
          Needs the Nächste Connector app on your Nextcloud.{" "}
          <a href={CONNECTOR_DOCS} target="_blank" rel="noreferrer" className="text-sky-700 underline dark:text-sky-400">
            How to set it up
          </a>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setResult(null);
          setBusy("install");
          save();
          try {
            setResult(await installApp(target(), app));
          } catch (err) {
            setError(describe(err));
          } finally {
            setBusy(null);
          }
        }}
      >
        <Field label="Nextcloud address">
          <input className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://cloud.example.com" required inputMode="url" />
        </Field>
        {insecure && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Browsers block plain http:// addresses from this page, except localhost. Use https.
          </p>
        )}
        <Field label="Connector key" hint="Settings → Administration → Additional settings → Nächste Connector">
          <input className={`${inputClass} font-mono`} type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="nxk_…" required autoComplete="off" />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Remember the key in this browser
        </label>
        {error && <ErrorNote message={error} />}
        {status && !error && (
          <p className="text-sm text-emerald-700 dark:text-emerald-400">
            Connected to Nextcloud {status.nextcloud}, connector {status.connector}.
          </p>
        )}
        {result && (
          <p className="text-sm">
            {app.appId} {result.version} was {result.action}.{" "}
            <a href={result.url} target="_blank" rel="noreferrer" className="text-sky-700 underline dark:text-sky-400">
              Open it in your Nextcloud
            </a>
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            busy={busy === "test"}
            disabled={!url || !key || busy !== null}
            onClick={async () => {
              setError(null);
              setStatus(null);
              setBusy("test");
              save();
              try {
                setStatus(await testConnection(target()));
              } catch (err) {
                setError(describe(err));
              } finally {
                setBusy(null);
              }
            }}
          >
            Test connection
          </Button>
          <Button type="submit" variant="primary" busy={busy === "install"} disabled={busy !== null}>
            Install {app.appId}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
