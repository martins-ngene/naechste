"use client";

import { useState, type FormEvent } from "react";
import type { AppSpec, EntitySpec, FieldSpec } from "@/lib/types";
import { cx } from "@/components/ui";

/*
 * Instant preview: a look-alike of the generated app's UI, drawn from the
 * spec in the browser. Records live only in this page's memory. The real
 * app (PHP + Vue) runs in "Run in Nextcloud".
 */

type Value = string | number | boolean | null;
type Row = Record<string, Value> & { id: number };

const NC_BLUE = "#0082c9";

function navigation(spec: AppSpec) {
  if (spec.navigation && spec.navigation.length > 0) return spec.navigation;
  return spec.entities.map((e) => ({ entity: e.name, label: e.labelPlural }));
}

function listFields(entity: EntitySpec): FieldSpec[] {
  const names = entity.listFields?.length ? entity.listFields : entity.fields.slice(0, 3).map((f) => f.name);
  return names.map((n) => entity.fields.find((f) => f.name === n)).filter((f): f is FieldSpec => !!f);
}

function format(field: FieldSpec, value: Value): string {
  if (value === null || value === "") return "—";
  if (field.type === "boolean") return value ? "Yes" : "No";
  if (field.type === "date" && typeof value === "string") return new Date(`${value}T00:00`).toLocaleDateString();
  if (field.type === "datetime" && typeof value === "string") return new Date(value).toLocaleString();
  return String(value);
}

/** One sample record per entity, so the list isn't empty. */
function sample(entity: EntitySpec): Row {
  const row: Row = { id: 1 };
  const today = new Date().toISOString().slice(0, 10);
  for (const field of entity.fields) {
    row[field.name] =
      field.type === "string"
        ? field.name === entity.titleField
          ? `Example ${entity.label.toLowerCase()}`
          : `Sample ${field.label.toLowerCase()}`
        : field.type === "text"
          ? "A longer note written here."
          : field.type === "number"
            ? 3
            : field.type === "boolean"
              ? true
              : field.type === "date"
                ? today
                : field.type === "datetime"
                  ? `${today}T09:30`
                  : field.options?.[0] ?? null;
  }
  return row;
}

function FieldInput({ field, value, onChange }: { field: FieldSpec; value: Value; onChange: (v: Value) => void }) {
  const base = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#0082c9]";
  switch (field.type) {
    case "text":
      return <textarea className={base} rows={3} value={(value as string) ?? ""} required={field.required} onChange={(e) => onChange(e.target.value)} />;
    case "number":
      return (
        <input
          className={base}
          type="number"
          step="any"
          value={value === null ? "" : String(value)}
          required={field.required}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      );
    case "boolean":
      return (
        <input
          type="checkbox"
          className="size-4 accent-[#0082c9]"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
      );
    case "date":
    case "datetime":
      return (
        <input
          className={base}
          type={field.type === "date" ? "date" : "datetime-local"}
          value={(value as string) ?? ""}
          required={field.required}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "enum":
      return (
        <select className={base} value={(value as string) ?? ""} required={field.required} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Choose…</option>
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    default:
      return <input className={base} value={(value as string) ?? ""} required={field.required} onChange={(e) => onChange(e.target.value)} />;
  }
}

function EntityView({ entity, rows, setRows }: { entity: EntitySpec; rows: Row[]; setRows: (rows: Row[]) => void }) {
  const [mode, setMode] = useState<{ kind: "list" } | { kind: "form"; row?: Row } | { kind: "detail"; row: Row }>({ kind: "list" });
  const [draft, setDraft] = useState<Record<string, Value>>({});
  const columns = listFields(entity);
  const canEdit = entity.views.includes("form");
  const canOpen = entity.views.includes("detail");

  const openForm = (row?: Row) => {
    setDraft(row ? { ...row } : Object.fromEntries(entity.fields.map((f) => [f.name, f.type === "boolean" ? false : null])));
    setMode({ kind: "form", row });
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (mode.kind !== "form") return;
    if (mode.row) {
      const updated = { ...mode.row, ...draft } as Row;
      setRows(rows.map((r) => (r.id === updated.id ? updated : r)));
    } else {
      setRows([...rows, { ...draft, id: Math.max(0, ...rows.map((r) => r.id)) + 1 } as Row]);
    }
    setMode({ kind: "list" });
  };

  if (mode.kind === "form") {
    return (
      <form onSubmit={save} className="flex max-w-lg flex-col gap-4">
        <h2 className="text-lg font-semibold">{mode.row ? `Edit ${entity.label.toLowerCase()}` : `New ${entity.label.toLowerCase()}`}</h2>
        {entity.fields.map((field) => (
          <label key={field.name} className="flex flex-col gap-1 text-sm">
            <span className="font-medium">
              {field.label}
              {field.required && <span className="text-red-600"> *</span>}
            </span>
            <FieldInput field={field} value={draft[field.name] ?? null} onChange={(v) => setDraft({ ...draft, [field.name]: v })} />
            {field.description && <span className="text-xs text-zinc-500">{field.description}</span>}
          </label>
        ))}
        <div className="flex gap-2">
          <button type="submit" className="rounded-full px-4 py-2 text-sm font-medium text-white" style={{ background: NC_BLUE }}>
            Save
          </button>
          <button type="button" className="rounded-full px-4 py-2 text-sm hover:bg-zinc-100" onClick={() => setMode({ kind: "list" })}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  if (mode.kind === "detail") {
    const row = mode.row;
    return (
      <div className="flex max-w-lg flex-col gap-4">
        <button type="button" className="w-fit text-sm text-zinc-500 hover:underline" onClick={() => setMode({ kind: "list" })}>
          ← {entity.labelPlural}
        </button>
        <h2 className="text-lg font-semibold">{String(row[entity.titleField] ?? entity.label)}</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {entity.fields.map((field) => (
            <div key={field.name} className="contents">
              <dt className="text-zinc-500">{field.label}</dt>
              <dd>{format(field, row[field.name] ?? null)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2">
          {canEdit && (
            <button type="button" className="rounded-full border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-100" onClick={() => openForm(row)}>
              Edit
            </button>
          )}
          <button
            type="button"
            className="rounded-full px-4 py-2 text-sm text-red-700 hover:bg-red-50"
            onClick={() => {
              setRows(rows.filter((r) => r.id !== row.id));
              setMode({ kind: "list" });
            }}
          >
            Delete
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">{entity.labelPlural}</h2>
        {canEdit && (
          <button type="button" className="rounded-full px-4 py-2 text-sm font-medium text-white" style={{ background: NC_BLUE }} onClick={() => openForm()}>
            New {entity.label.toLowerCase()}
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-500">No {entity.labelPlural.toLowerCase()} yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                {columns.map((c) => (
                  <th key={c.name} className="px-2 py-2 font-medium">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className={cx("border-b border-zinc-100", canOpen && "cursor-pointer hover:bg-zinc-50")}
                  onClick={() => canOpen && setMode({ kind: "detail", row })}
                >
                  {columns.map((c) => (
                    <td key={c.name} className="px-2 py-2">
                      {format(c, row[c.name] ?? null)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AppMock({ spec }: { spec: AppSpec }) {
  const nav = navigation(spec);
  const [active, setActive] = useState(nav[0]?.entity ?? spec.entities[0].name);
  const [data, setData] = useState<Record<string, Row[]>>(() =>
    Object.fromEntries(spec.entities.map((e) => [e.name, [sample(e)]])),
  );
  const entity = spec.entities.find((e) => e.name === active) ?? spec.entities[0];

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-sm dark:border-zinc-800">
      <div className="flex items-center gap-3 px-4 py-2.5 text-sm text-white" style={{ background: NC_BLUE }}>
        <span className="font-semibold">{spec.name}</span>
        <span className="truncate opacity-80">{spec.summary}</span>
      </div>
      <div className="grid min-h-[26rem] sm:grid-cols-[13rem_1fr]">
        <nav aria-label={`${spec.name} navigation`} className="border-b border-zinc-200 bg-zinc-50 p-2 sm:border-b-0 sm:border-r">
          <ul className="flex flex-col gap-0.5 text-sm">
            {nav.map((item) => (
              <li key={item.entity}>
                <button
                  type="button"
                  onClick={() => setActive(item.entity)}
                  className={cx(
                    "w-full rounded-lg px-3 py-2 text-left",
                    item.entity === active ? "bg-[#0082c9]/10 font-medium text-[#00639a]" : "hover:bg-zinc-100",
                  )}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <main className="p-5">
          <EntityView
            key={entity.name}
            entity={entity}
            rows={data[entity.name] ?? []}
            setRows={(rows) => setData((d) => ({ ...d, [entity.name]: rows }))}
          />
        </main>
      </div>
      {spec.dashboardWidget && (
        <p className="border-t border-zinc-200 px-4 py-2 text-xs text-zinc-500">
          Also adds a dashboard widget: {spec.dashboardWidget.title}
        </p>
      )}
    </div>
  );
}
