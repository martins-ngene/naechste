import "server-only";
import { parseAppSpec, specToFiles, type AppSpec, type RenderOptions } from "@naechste/generator";
import { z } from "zod";

/**
 * The generated app sent by the browser to the preview, download and export
 * routes: either the spec (re-rendered here, with optional publishing
 * details) or the files themselves.
 */

export const APP_ID = /^[a-z][a-z0-9_]{2,62}$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const publishingSchema = z
  .object({
    authorName: z.string().trim().min(1).max(100).optional(),
    authorEmail: z.email().max(200).optional(),
    repositoryUrl: z
      .url({ protocol: /^https$/ })
      .max(300)
      .optional(),
    version: z.string().regex(SEMVER, "version must look like 1.0.0").optional(),
  })
  .strict();

export type Publishing = z.infer<typeof publishingSchema>;

export const filesSchema = z
  .array(z.object({ path: z.string().min(1).max(255), contents: z.string() }))
  .min(1)
  .max(500);

export const appInputSchema = z.union([
  z.object({ spec: z.unknown(), publishing: publishingSchema.optional() }),
  z.object({
    appId: z.string().regex(APP_ID, "appId must be a Nextcloud app id"),
    files: filesSchema,
  }),
]);

export type AppInput = z.infer<typeof appInputSchema>;

export interface ResolvedApp {
  appId: string;
  files: { path: string; contents: string }[];
  spec?: AppSpec;
}

/** Turns publishing details into render options for the generator. */
export function renderOptions(publishing: Publishing = {}): RenderOptions {
  const options: RenderOptions = {};
  if (publishing.authorName) {
    options.author = { name: publishing.authorName, email: publishing.authorEmail };
  }
  if (publishing.version) options.version = publishing.version;
  if (publishing.repositoryUrl) {
    const repo = publishing.repositoryUrl.replace(/\/+$/, "").replace(/\.git$/, "");
    options.repositoryUrl = repo;
    // GitHub, GitLab, Codeberg and Gitea all serve issues under /issues.
    options.bugsUrl = `${repo}/issues`;
  }
  return options;
}

/** Resolves the app; throws SpecError for an invalid spec. */
export function resolveApp(input: AppInput, extra: RenderOptions = {}): ResolvedApp {
  if ("spec" in input) {
    const spec = parseAppSpec(input.spec);
    return {
      appId: spec.appId,
      spec,
      files: specToFiles(spec, { ...renderOptions(input.publishing), ...extra }),
    };
  }
  return { appId: input.appId, files: input.files };
}
