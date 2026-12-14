"use client";

import { useState } from "react";
import { isAppIdTaken } from "@/lib/client-api";
import type { AppStoreCheck, AppStoreReport } from "@/lib/types";
import { Button, cx } from "@/components/ui";

const BADGE: Record<AppStoreCheck["status"], { label: string; className: string }> = {
  pass: { label: "Pass", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  warn: { label: "Fix", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300" },
  fail: { label: "Blocks", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
  todo: { label: "You do", className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300" },
};

const RANK: Record<AppStoreCheck["status"], number> = { fail: 0, warn: 1, todo: 2, pass: 3 };

export function AppStoreChecks({ report }: { report: AppStoreReport }) {
  const [name, setName] = useState<"idle" | "checking" | boolean | null>("idle");
  const checks = [...report.checks].sort((a, b) => RANK[a.status] - RANK[b.status]);
  const counts = report.checks.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.status]: (acc[c.status] ?? 0) + 1 }), {});

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <p className="font-medium">
          {report.ready ? "Nothing blocks publishing." : "Some checks block publishing."}{" "}
          <span className="font-normal text-zinc-500">
            {counts.fail ?? 0} blocking, {counts.warn ?? 0} to fix, {counts.todo ?? 0} for you, {counts.pass ?? 0} passed.
          </span>
        </p>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Fill in the publishing details to clear most warnings. Signing and uploading the release stay with you.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            busy={name === "checking"}
            onClick={async () => {
              setName("checking");
              setName(await isAppIdTaken(report.appId).catch(() => null));
            }}
          >
            Is “{report.appId}” free in the App Store?
          </Button>
          {name === true && <span className="text-red-700 dark:text-red-400">Taken. Pick another app id before publishing.</span>}
          {name === false && <span className="text-emerald-700 dark:text-emerald-400">Free, as of now.</span>}
          {name === null && <span className="text-zinc-500">The App Store didn’t answer. Try again later.</span>}
        </div>
      </div>
      <ul className="flex flex-col divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {checks.map((check) => (
          <li key={check.id} className="flex items-start gap-3 p-3 text-sm">
            <span className={cx("mt-0.5 w-16 shrink-0 rounded-full px-2 py-0.5 text-center text-xs font-medium", BADGE[check.status].className)}>
              {BADGE[check.status].label}
            </span>
            <div>
              <p className="font-medium">{check.title}</p>
              <p className="text-zinc-600 dark:text-zinc-400">{check.details}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
