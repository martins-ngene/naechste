"use client";

import { useMemo, useState } from "react";
import type { AppFile } from "@/lib/types";
import { CopyButton, cx } from "@/components/ui";

const MAX_SHOWN = 120_000;

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

interface Folder {
  name: string;
  folders: Map<string, Folder>;
  files: AppFile[];
}

function buildTree(files: AppFile[]): Folder {
  const root: Folder = { name: "", folders: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    let folder = root;
    for (const part of parts.slice(0, -1)) {
      let next = folder.folders.get(part);
      if (!next) {
        next = { name: part, folders: new Map(), files: [] };
        folder.folders.set(part, next);
      }
      folder = next;
    }
    folder.files.push(file);
  }
  return root;
}

function TreeView({
  folder,
  depth,
  selected,
  onSelect,
}: {
  folder: Folder;
  depth: number;
  selected: string;
  onSelect: (path: string) => void;
}) {
  const folders = [...folder.folders.values()].sort((a, b) => a.name.localeCompare(b.name));
  const files = [...folder.files].sort((a, b) => a.path.localeCompare(b.path));
  return (
    <ul>
      {folders.map((child) => (
        <li key={child.name}>
          <details open={depth < 1 || child.files.some((f) => f.path === selected)}>
            <summary
              className="cursor-pointer select-none truncate py-0.5 text-zinc-600 dark:text-zinc-400"
              style={{ paddingLeft: depth * 12 }}
            >
              {child.name}/
            </summary>
            <TreeView folder={child} depth={depth + 1} selected={selected} onSelect={onSelect} />
          </details>
        </li>
      ))}
      {files.map((file) => (
        <li key={file.path}>
          <button
            type="button"
            onClick={() => onSelect(file.path)}
            className={cx(
              "w-full truncate rounded px-1 py-0.5 text-left",
              file.path === selected ? "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200" : "hover:bg-zinc-100 dark:hover:bg-zinc-900",
            )}
            style={{ paddingLeft: depth * 12 + 4 }}
          >
            {file.path.split("/").at(-1)}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Tree of the generated files with a read-only code viewer. */
export function FileBrowser({ files }: { files: AppFile[] }) {
  const tree = useMemo(() => buildTree(files), [files]);
  const [selected, setSelected] = useState(
    () => files.find((f) => f.path === "appinfo/info.xml")?.path ?? files[0]?.path ?? "",
  );
  const file = files.find((f) => f.path === selected) ?? files[0];
  const size = file ? new TextEncoder().encode(file.contents).length : 0;
  const truncated = file ? file.contents.length > MAX_SHOWN : false;
  const minified = file ? /\.m?js$/.test(file.path) && file.path.startsWith("js/") : false;

  return (
    <div className="grid min-h-[28rem] overflow-hidden rounded-xl border border-zinc-200 text-sm sm:grid-cols-[14rem_1fr] dark:border-zinc-800">
      <nav aria-label="Files" className="max-h-[36rem] overflow-auto border-b border-zinc-200 p-2 font-mono text-xs sm:border-b-0 sm:border-r dark:border-zinc-800">
        <p className="px-1 pb-2 text-zinc-500">{files.length} files</p>
        <TreeView folder={tree} depth={0} selected={file?.path ?? ""} onSelect={setSelected} />
      </nav>
      {file && (
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
            <span className="truncate font-mono text-xs">{file.path}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-zinc-500">
              {formatSize(size)}
              <CopyButton value={file.contents} />
            </span>
          </div>
          {minified && (
            <p className="border-b border-zinc-200 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800">
              Prebuilt frontend bundle. Its source is in src/.
            </p>
          )}
          <pre className="max-h-[36rem] flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">
            <code>{truncated ? file.contents.slice(0, MAX_SHOWN) : file.contents}</code>
          </pre>
          {truncated && (
            <p className="border-t border-zinc-200 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800">
              Showing the first {formatSize(MAX_SHOWN)}. Download the app to see the whole file.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
