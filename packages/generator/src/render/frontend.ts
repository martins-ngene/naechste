import { listFieldsFor, navigationFor, type AppSpec } from "../spec.js";
import { apiSegment } from "../naming.js";
import type { RenderContext } from "./context.js";
import frontendDependencies from "../frontend-dependencies.json" with { type: "json" };

/** Frontend dependency versions, aligned with nextcloud/app_template. */
export const FRONTEND_DEPENDENCIES = frontendDependencies;

export function renderPackageJson(spec: AppSpec, ctx: RenderContext): string {
  // @nextcloud/vite-config names the bundle after the package: js/<appId>-main.mjs
  const pkg = {
    name: spec.appId,
    version: ctx.version,
    private: true,
    license: "AGPL-3.0-or-later",
    type: "module",
    scripts: {
      build: "vite build",
      dev: "vite --mode development build",
      watch: "vite --mode development build --watch",
    },
    browserslist: ["extends @nextcloud/browserslist-config"],
    ...FRONTEND_DEPENDENCIES,
    engines: { node: ">=22" },
  };
  return JSON.stringify(pkg, null, 2) + "\n";
}

/** The data the generic Vue components render, passed as initial state. */
export function uiSpec(spec: AppSpec) {
  return {
    appName: spec.name,
    entities: spec.entities.map((entity) => ({
      name: entity.name,
      label: entity.label,
      labelPlural: entity.labelPlural,
      path: apiSegment(entity),
      titleField: entity.titleField,
      listFields: listFieldsFor(entity),
      views: entity.views,
      fields: entity.fields.map((f) => ({
        name: f.name,
        label: f.label,
        type: f.type,
        required: f.required,
        ...(f.options ? { options: f.options } : {}),
        ...(f.description ? { description: f.description } : {}),
      })),
    })),
    navigation: navigationFor(spec),
  };
}

export function renderComposerJson(spec: AppSpec, namespace: string): string {
  return (
    JSON.stringify(
      {
        name: `nextcloud/${spec.appId}`,
        description: spec.summary,
        license: "AGPL-3.0-or-later",
        autoload: { "psr-4": { [`OCA\\${namespace}\\`]: "lib/" } },
        require: { php: ">=8.2" },
      },
      null,
      "\t",
    ) + "\n"
  );
}
