import { listFieldsFor, navigationFor, type AppSpec } from "../spec.js";
import { apiSegment } from "../naming.js";
import type { RenderContext } from "./context.js";

/** Frontend dependency versions, aligned with nextcloud/app_template. */
export const FRONTEND_DEPENDENCIES = {
  dependencies: {
    "@nextcloud/axios": "^2.6.0",
    "@nextcloud/l10n": "^3.4.1",
    "@nextcloud/router": "^3.2.0",
    "@nextcloud/vue": "^9.15.0",
    vue: "^3.5.47",
  },
  devDependencies: {
    "@nextcloud/browserslist-config": "^3.1.2",
    "@nextcloud/vite-config": "^2.5.4",
    "@vue/tsconfig": "^0.9.1",
    typescript: "^5.9.3",
    vite: "^7.3.2",
  },
} as const;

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

/** src/spec.ts: the data the generic Vue components render. */
export function renderFrontendSpec(spec: AppSpec): string {
  const entities = spec.entities.map((entity) => ({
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
  }));
  const json = (value: unknown) =>
    JSON.stringify(value, null, "\t");
  return `/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Generated from the app spec. The components in src/components render
 * whatever is described here.
 */
import type { EntityMeta, NavigationMeta } from './types'

export const APP_ID = ${JSON.stringify(spec.appId)}

export const APP_NAME = ${JSON.stringify(spec.name)}

export const ENTITIES: EntityMeta[] = ${json(entities)}

export const NAVIGATION: NavigationMeta[] = ${json(navigationFor(spec))}
`;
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
