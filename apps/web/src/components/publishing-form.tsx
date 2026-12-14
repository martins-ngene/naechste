"use client";

import { useState, type ChangeEvent } from "react";
import type { Publishing } from "@/lib/types";
import { Button, Field, Panel, inputClass } from "@/components/ui";

/**
 * Author, version and repository written into info.xml. Applying them
 * re-renders the app from its spec (no model call).
 */
export function PublishingForm({
  value,
  busy,
  onApply,
}: {
  value: Publishing;
  busy: boolean;
  onApply: (publishing: Publishing) => void;
}) {
  const [draft, setDraft] = useState<Publishing>(value);
  const set = (key: keyof Publishing) => (e: ChangeEvent<HTMLInputElement>) =>
    setDraft({ ...draft, [key]: e.target.value });

  return (
    <Panel
      title="Publishing details"
      description="Written into appinfo/info.xml. Used for downloads, previews and installs."
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onApply(draft);
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Author name">
            <input className={inputClass} value={draft.authorName ?? ""} onChange={set("authorName")} maxLength={100} autoComplete="name" />
          </Field>
          <Field label="Author email">
            <input className={inputClass} type="email" value={draft.authorEmail ?? ""} onChange={set("authorEmail")} autoComplete="email" />
          </Field>
          <Field label="Repository URL" hint="https://github.com/you/your-app">
            <input className={inputClass} type="url" value={draft.repositoryUrl ?? ""} onChange={set("repositoryUrl")} placeholder="https://" />
          </Field>
          <Field label="Version" hint="Semantic version, e.g. 1.0.0">
            <input className={inputClass} value={draft.version ?? ""} onChange={set("version")} placeholder="0.1.0" pattern="\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?" />
          </Field>
        </div>
        <Button type="submit" busy={busy} className="w-fit">
          Apply to the app
        </Button>
      </form>
    </Panel>
  );
}
