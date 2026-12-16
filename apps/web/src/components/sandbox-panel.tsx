"use client";

import { useEffect, useRef, useState } from "react";
import { createPreview, getPreview, stopPreview, type AppPayload } from "@/lib/client-api";
import type { CreatedPreview } from "@/lib/types";
import { Button, CopyButton, ErrorNote, Panel, Spinner, errorMessage } from "@/components/ui";

type Status = "idle" | "starting" | "booting" | "ready" | "expired";

function minutesLeft(expiresAt: string, now: number): number {
  return Math.max(0, Math.round((new Date(expiresAt).getTime() - now) / 60_000));
}

/**
 * Starts a throwaway Nextcloud with the app installed and polls until it's ready.
 * Rendered only in the browser, after an app was generated.
 */
export function SandboxPanel({ app }: { app: AppPayload }) {
  const [status, setStatus] = useState<Status>("idle");
  const [preview, setPreview] = useState<CreatedPreview | null>(null);
  const [error, setError] = useState<ReturnType<typeof errorMessage> | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const previewRef = useRef<CreatedPreview | null>(null);

  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  // Poll every 3 seconds while booting, then once a minute to catch expiry.
  useEffect(() => {
    if (!preview || (status !== "booting" && status !== "ready")) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const state = await getPreview(preview.previewId);
        if (!cancelled) setStatus(state.status);
      } catch {
        // Keep the last known state; the next poll retries.
      }
      if (!cancelled) setNow(Date.now());
    };
    const timer = setInterval(tick, status === "booting" ? 3000 : 60_000);
    void tick();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [preview, status]);

  // The parent remounts this panel for each new version of the app; stop
  // the old version's preview when that happens.
  useEffect(
    () => () => {
      const running = previewRef.current;
      if (running) void stopPreview(running.previewId).catch(() => {});
    },
    [],
  );

  const start = async () => {
    setError(null);
    setStatus("starting");
    try {
      const created = await createPreview(app);
      setPreview(created);
      setStatus("booting");
    } catch (e) {
      setError(errorMessage(e));
      setStatus("idle");
    }
  };

  const stop = async () => {
    if (!preview) return;
    await stopPreview(preview.previewId).catch(() => {});
    setPreview(null);
    setStatus("idle");
  };

  return (
    <Panel
      title="Run in Nextcloud"
      description="Starts a throwaway Nextcloud with the real app installed. It deletes itself when the time runs out."
    >
      {error && <ErrorNote {...error} />}
      {(status === "idle" || status === "expired") && (
        <>
          {status === "expired" && <p className="text-sm text-zinc-500">That preview has ended.</p>}
          <Button variant="primary" className="w-fit" onClick={start}>
            Start a Nextcloud preview
          </Button>
        </>
      )}
      {status === "starting" && (
        <p className="flex items-center gap-2 text-sm">
          <Spinner /> Creating the preview…
        </p>
      )}
      {preview && (status === "booting" || status === "ready") && (
        <div className="flex flex-col gap-3 text-sm">
          <p className="flex items-center gap-2">
            {status === "booting" ? (
              <>
                <Spinner /> Nextcloud is starting. This usually takes under a minute.
              </>
            ) : (
              <>
                <span className="text-emerald-600">●</span> Ready. {minutesLeft(preview.expiresAt, now)} minutes left.
              </>
            )}
          </p>
          <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 rounded-lg bg-zinc-50 p-3 font-mono text-xs dark:bg-zinc-900">
            <dt className="text-zinc-500">User</dt>
            <dd>{preview.username}</dd>
            <CopyButton value={preview.username} />
            <dt className="text-zinc-500">Password</dt>
            <dd className="truncate">{preview.password}</dd>
            <CopyButton value={preview.password} />
          </dl>
          <div className="flex flex-wrap gap-2">
            <a
              href={preview.url}
              target="_blank"
              rel="noreferrer"
              aria-disabled={status !== "ready"}
              className={
                status === "ready"
                  ? "rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
                  : "pointer-events-none rounded-full bg-zinc-200 px-4 py-2 text-sm font-medium text-zinc-500 dark:bg-zinc-800"
              }
            >
              Open the preview
            </a>
            <Button variant="danger" onClick={stop}>
              Stop it now
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
