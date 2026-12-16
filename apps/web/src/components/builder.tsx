"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { AppMock } from "@/components/app-mock";
import { AppStoreChecks } from "@/components/app-store-checks";
import { FileBrowser } from "@/components/file-browser";
import { GitHubPanel } from "@/components/github-panel";
import { InstallPanel } from "@/components/install-panel";
import { Progress } from "@/components/progress";
import { PublishingForm } from "@/components/publishing-form";
import { SandboxPanel } from "@/components/sandbox-panel";
import { Button, ErrorNote, Panel, cx, errorMessage, inputClass } from "@/components/ui";
import { cleanPublishing, downloadApp, generateApp } from "@/lib/client-api";
import type { AppSpec, GenerateResult, GenerateStage, Publishing } from "@/lib/types";

const MAX_PROMPT = 2000;
const MAX_INSTRUCTION = 500;
const STORAGE_KEY = "naechste.app";

const EXAMPLES = [
  "A leave request tracker where staff ask for time off and managers approve or reject it",
  "A book club app to track the books we read, our meetings and who hosts each one",
  "An equipment loan log for the office: item, borrower, due date and whether it came back",
  "A small CRM for leads with company, contact, status and the next follow-up date",
];

type Tab = "preview" | "files" | "spec" | "store";

const TABS: { id: Tab; label: string }[] = [
  { id: "preview", label: "Preview" },
  { id: "files", label: "Files" },
  { id: "spec", label: "Spec" },
  { id: "store", label: "App Store checks" },
];

interface Saved {
  result: GenerateResult;
  publishing: Publishing;
}

// The last app survives a reload and the round trip to GitHub's sign-in.
const noop = () => () => {};
function useSaved(): string | null {
  return useSyncExternalStore(
    noop,
    () => sessionStorage.getItem(STORAGE_KEY),
    () => null,
  );
}
function useGitHubReturn(): string | null {
  return useSyncExternalStore(
    noop,
    () => new URLSearchParams(window.location.search).get("github"),
    () => null,
  );
}

function persist(saved: Saved | null) {
  try {
    if (saved) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Too big or storage disabled; the app just won't survive a reload.
  }
}

function SpecEditor({ spec, busy, onRender }: { spec: AppSpec; busy: boolean; onRender: (spec: AppSpec) => void }) {
  const original = useMemo(() => JSON.stringify(spec, null, 2), [spec]);
  const [text, setText] = useState(original);
  const [invalid, setInvalid] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Everything in the app is rendered from this spec. Edit it and render again; this doesn’t call the model.
      </p>
      <textarea
        className={`${inputClass} min-h-[28rem] font-mono text-xs leading-relaxed`}
        value={text}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          setInvalid(null);
        }}
      />
      {invalid && <ErrorNote message={invalid} />}
      <div className="flex gap-2">
        <Button
          variant="primary"
          busy={busy}
          disabled={text === original}
          onClick={() => {
            try {
              onRender(JSON.parse(text) as AppSpec);
            } catch {
              setInvalid("That isn't valid JSON.");
            }
          }}
        >
          Render from this spec
        </Button>
        <Button disabled={text === original} onClick={() => setText(original)}>
          Undo my edits
        </Button>
      </div>
    </div>
  );
}

const CHANGE_EXAMPLES = ["Add a due date field", "Make the note required", "Add a priority: low, normal, high"];

/** "Add a due date field": asks the model to change the current app. */
function ChangeForm({ busy, disabled, onChange }: { busy: boolean; disabled: boolean; onChange: (instruction: string) => void }) {
  const [instruction, setInstruction] = useState("");
  const ready = instruction.trim().length >= 3 && !disabled;
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (ready) onChange(instruction.trim());
  };
  return (
    <form onSubmit={send} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <label htmlFor="change" className="text-sm font-medium">
        Change this app
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="change"
          className={`${inputClass} flex-1`}
          value={instruction}
          maxLength={MAX_INSTRUCTION}
          placeholder="Add a due date field"
          onChange={(e) => setInstruction(e.target.value)}
        />
        <Button type="submit" variant="primary" busy={busy} disabled={!ready}>
          Apply change
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {CHANGE_EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => setInstruction(example)}
            className="rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-600 hover:border-zinc-400 dark:border-zinc-800 dark:text-zinc-400"
          >
            {example}
          </button>
        ))}
      </div>
      <p className="text-xs text-zinc-500">
        The app id stays the same, so installing again updates the app you already installed.
      </p>
    </form>
  );
}

export function Builder() {
  const savedText = useSaved();
  const restored = useMemo<Saved | null>(() => {
    try {
      return savedText ? (JSON.parse(savedText) as Saved) : null;
    } catch {
      return null;
    }
  }, [savedText]);
  const githubReturn = useGitHubReturn();

  const [prompt, setPrompt] = useState("");
  // undefined: nothing new this visit, show what was restored.
  const [current, setCurrent] = useState<Saved | null | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const [running, setRunning] = useState<null | { kind: "prompt" | "edit" | "render"; stages: GenerateStage[]; startedAt: number }>(null);
  const [error, setError] = useState<ReturnType<typeof errorMessage> | null>(null);
  const [tab, setTab] = useState<Tab>("preview");
  const [downloading, setDownloading] = useState<"zip" | "tar.gz" | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const app = current === undefined ? restored : current;
  const result = app?.result ?? null;
  const publishing = useMemo(() => app?.publishing ?? {}, [app]);
  const payload = useMemo(() => (result ? { appId: result.spec.appId, files: result.files } : null), [result]);

  // Drop ?github=… from the address once read.
  useEffect(() => {
    if (githubReturn) window.history.replaceState(null, "", window.location.pathname);
  }, [githubReturn]);

  const run = async (
    input: { prompt: string } | { spec: AppSpec } | { spec: AppSpec; instruction: string },
    nextPublishing: Publishing,
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    const kind = "prompt" in input ? "prompt" : "instruction" in input ? "edit" : "render";
    setRunning({ kind, stages: [], startedAt: Date.now() });
    try {
      const generated = await generateApp(input, {
        publishing: nextPublishing,
        signal: controller.signal,
        onStage: (stage) => setRunning((r) => r && { ...r, stages: [...r.stages, stage] }),
      });
      const saved = { result: generated, publishing: nextPublishing };
      setCurrent(saved);
      setRevision((n) => n + 1);
      persist(saved);
      if (kind !== "render") setTab("preview");
    } catch (e) {
      if (!controller.signal.aborted) setError(errorMessage(e));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunning(null);
      }
    }
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (prompt.trim().length < 10 || running) return;
    void run({ prompt: prompt.trim() }, publishing);
  };

  const download = async (format: "zip" | "tar.gz") => {
    if (!payload) return;
    setDownloading(format);
    try {
      await downloadApp(payload, format);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="flex w-full flex-col gap-8">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label htmlFor="prompt" className="text-sm font-medium">
          Describe your app
        </label>
        <textarea
          id="prompt"
          className={`${inputClass} min-h-28 text-base`}
          value={prompt}
          maxLength={MAX_PROMPT}
          placeholder="A tracker for our team's leave requests, with start and end dates, a reason and an approval status"
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setPrompt(example)}
              className="rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-600 hover:border-zinc-400 dark:border-zinc-800 dark:text-zinc-400"
            >
              {example.split(" ").slice(0, 5).join(" ")}…
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="primary" busy={running?.kind === "prompt"} disabled={prompt.trim().length < 10 || !!running}>
            {result ? "Generate a new app" : "Generate the app"}
          </Button>
          {running && (
            <Button
              onClick={() => {
                abortRef.current?.abort();
                abortRef.current = null;
                setRunning(null);
              }}
            >
              Cancel
            </Button>
          )}
          <span className="text-xs text-zinc-500">
            {prompt.length}/{MAX_PROMPT} · ⌘/Ctrl + Enter
          </span>
        </div>
      </form>

      {githubReturn === "failed" && <ErrorNote message="GitHub sign-in didn’t finish. Try again from Export to GitHub." />}
      {error && <ErrorNote {...error} />}
      {running && <Progress stages={running.stages} startedAt={running.startedAt} />}

      {result && payload && (
        <section aria-label="Generated app" className="flex flex-col gap-6">
          <header className="flex flex-wrap items-end justify-between gap-4 border-t border-zinc-200 pt-8 dark:border-zinc-800">
            <div>
              <p className="font-mono text-xs text-zinc-500">
                {result.spec.appId} · {result.files.length} files
              </p>
              <h2 className="text-2xl font-semibold tracking-tight">{result.spec.name}</h2>
              <p className="text-zinc-600 dark:text-zinc-400">{result.spec.summary}</p>
            </div>
            <Button
              onClick={() => {
                setCurrent(null);
                persist(null);
              }}
            >
              Clear
            </Button>
          </header>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="flex min-w-0 flex-col gap-4">
              <ChangeForm
                key={`change-${revision}`}
                busy={running?.kind === "edit"}
                disabled={!!running}
                onChange={(instruction) => void run({ spec: result.spec, instruction }, publishing)}
              />
              <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    type="button"
                    aria-selected={tab === t.id}
                    onClick={() => setTab(t.id)}
                    className={cx(
                      "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm",
                      tab === t.id ? "border-sky-600 font-medium" : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200",
                    )}
                  >
                    {t.label}
                    {t.id === "store" && !result.appStore.ready && <span className="ml-1 text-red-600">•</span>}
                  </button>
                ))}
              </div>
              <div role="tabpanel">
                {tab === "preview" && (
                  <div className="flex flex-col gap-2">
                    <AppMock key={revision} spec={result.spec} />
                    <p className="text-xs text-zinc-500">
                      A quick look drawn in your browser; changes here aren’t saved. Run it in Nextcloud to try the real app.
                    </p>
                  </div>
                )}
                {tab === "files" && <FileBrowser key={revision} files={result.files} />}
                {tab === "spec" && (
                  <SpecEditor
                    key={revision}
                    spec={result.spec}
                    busy={running?.kind === "render"}
                    onRender={(spec) => void run({ spec }, publishing)}
                  />
                )}
                {tab === "store" && <AppStoreChecks key={revision} report={result.appStore} />}
              </div>
            </div>

            <aside className="flex flex-col gap-4">
              <SandboxPanel key={`sandbox-${revision}`} app={payload} />
              <Panel title="Download" description="One folder named after the app id. The .tar.gz is what the App Store takes.">
                <div className="flex gap-2">
                  <Button busy={downloading === "zip"} onClick={() => download("zip")}>
                    .zip
                  </Button>
                  <Button busy={downloading === "tar.gz"} onClick={() => download("tar.gz")}>
                    .tar.gz
                  </Button>
                </div>
              </Panel>
              <InstallPanel key={`install-${revision}`} app={payload} />
              <GitHubPanel spec={result.spec} publishing={publishing} />
              <PublishingForm
                key={`publishing-${revision}`}
                value={publishing}
                busy={running?.kind === "render"}
                onApply={(next) => void run({ spec: result.spec }, cleanPublishing(next) ?? {})}
              />
            </aside>
          </div>
        </section>
      )}
    </div>
  );
}
