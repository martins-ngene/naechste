"use client";

import { useEffect, useState } from "react";
import type { GenerateStage } from "@/lib/types";
import { Spinner, cx } from "@/components/ui";

const LABELS: Record<GenerateStage, string> = {
  spec: "Reading your description and designing the app",
  edit: "Applying your change to the design",
  repair: "Fixing a problem in the design",
  render: "Writing the app's files",
  check: "Running the App Store checks",
};

const ORDER: GenerateStage[] = ["spec", "edit", "repair", "render", "check"];

/** Stage list with an elapsed timer while generation runs. */
export function Progress({ stages, startedAt }: { stages: GenerateStage[]; startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const current = stages.at(-1);
  // A run starts with "spec" (new app) or "edit" (change); "repair" only
  // shows when it happened.
  const editing = stages.includes("edit");
  const shown = ORDER.filter((stage) => {
    if (stage === "repair") return stages.includes("repair");
    if (stage === "spec") return !editing;
    if (stage === "edit") return editing;
    return true;
  });
  const seconds = Math.max(0, (now - startedAt) / 1000);

  return (
    <div className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800" aria-live="polite">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">Generating</span>
        <span className="font-mono text-zinc-500">{seconds.toFixed(1)}s</span>
      </div>
      <ol className="mt-4 flex flex-col gap-2 text-sm">
        {shown.map((stage) => {
          const seen = stages.includes(stage);
          const active = stage === current;
          return (
            <li key={stage} className={cx("flex items-center gap-3", !seen && "text-zinc-400 dark:text-zinc-600")}>
              <span className="flex size-4 items-center justify-center">
                {active ? <Spinner className="text-sky-600" /> : seen ? <span className="text-emerald-600">✓</span> : "·"}
              </span>
              {LABELS[stage]}
            </li>
          );
        })}
      </ol>
      {(current === "spec" || current === "edit") && seconds > 20 && (
        <p className="mt-4 text-xs text-zinc-500">Bigger apps take the model a little longer.</p>
      )}
    </div>
  );
}
