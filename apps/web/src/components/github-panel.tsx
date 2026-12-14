"use client";

import { useEffect, useState } from "react";
import {
  exportToGitHub,
  getGitHubSession,
  signOutOfGitHub,
  type ExportResult,
  type GitHubSession,
} from "@/lib/client-api";
import type { AppSpec, Publishing } from "@/lib/types";
import { Button, ErrorNote, Field, Panel, errorMessage, inputClass } from "@/components/ui";

const PENDING_KEY = "naechste.githubExport";

interface Pending {
  repo: string;
  private: boolean;
}

function loadPending(appId: string): Pending {
  try {
    const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null") as Pending | null;
    if (pending?.repo) return pending;
  } catch {
    // Nothing saved.
  }
  return { repo: appId.replace(/_/g, "-"), private: false };
}

/** Creates a new GitHub repository with the app as its first commit. */
export function GitHubPanel({ spec, publishing }: { spec: AppSpec; publishing: Publishing }) {
  const [session, setSession] = useState<GitHubSession | null>(null);
  const [initial] = useState(() => loadPending(spec.appId));
  const [repo, setRepo] = useState(initial.repo);
  const [isPrivate, setPrivate] = useState(initial.private);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<ReturnType<typeof errorMessage> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getGitHubSession().then((s) => {
      if (!cancelled) setSession(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!session) return null;
  if (!session.configured) {
    return (
      <Panel title="Export to GitHub" description="GitHub export isn't set up on this server. Download the app and push it yourself." />
    );
  }

  const needsPrivateScope = isPrivate && session.connected && !session.canPrivate;

  const signIn = () => {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ repo, private: isPrivate } satisfies Pending));
    // A full page load: the login route redirects to GitHub.
    window.location.assign(new URL(`/api/github/login${isPrivate ? "?private=1" : ""}`, window.location.origin));
  };

  return (
    <Panel
      title="Export to GitHub"
      description="Creates a new repository in your account and pushes the app. info.xml will point at it."
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!session.connected || needsPrivateScope) return signIn();
          setBusy(true);
          setError(null);
          try {
            setResult(await exportToGitHub({ repo, private: isPrivate, spec, publishing }));
            sessionStorage.removeItem(PENDING_KEY);
          } catch (err) {
            const failure = errorMessage(err);
            if ("status" in (err as object) && (err as { status: number }).status === 401) {
              setSession({ ...session, connected: false });
            }
            setError(failure);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Repository name">
          <input
            className={`${inputClass} font-mono`}
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            pattern="[A-Za-z0-9._-]{1,100}"
            required
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
          Private repository
        </label>
        {error && <ErrorNote {...error} />}
        {result && (
          <p className="text-sm">
            Pushed to{" "}
            <a href={result.url} target="_blank" rel="noreferrer" className="font-mono text-sky-700 underline dark:text-sky-400">
              {result.fullName}
            </a>
            .
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" busy={busy}>
            {session.connected && !needsPrivateScope ? `Create ${session.login}/${repo || "…"}` : "Sign in with GitHub"}
          </Button>
          {session.connected && (
            <Button
              onClick={async () => {
                await signOutOfGitHub();
                setSession({ ...session, connected: false, login: undefined });
              }}
            >
              Sign out of GitHub
            </Button>
          )}
        </div>
        {needsPrivateScope && (
          <p className="text-xs text-zinc-500">Private repositories need one more GitHub permission. You’ll be asked to approve it.</p>
        )}
      </form>
    </Panel>
  );
}
