export interface Author {
  name: string;
  email?: string;
  homepage?: string;
}

export interface RenderOptions {
  /** App version written to info.xml and package.json. */
  version?: string;
  /** Used for the migration class name; pass a fixed date for reproducible output. */
  date?: Date;
  author?: Author;
  /** Where users report bugs; info.xml requires one. */
  bugsUrl?: string;
  /** Nextcloud server versions the app declares support for. */
  nextcloud?: { min: string; max: string };
  /** Source repository, written to info.xml as website and repository. */
  repositoryUrl?: string;
}

export type RenderContext = Required<RenderOptions>;

/** Current Nextcloud stable major version (35.0.4 when this was written). */
export const NEXTCLOUD_STABLE = "35";

export function resolveContext(options: RenderOptions = {}): RenderContext {
  return {
    version: options.version ?? "1.0.0",
    date: options.date ?? new Date(),
    author: options.author ?? { name: "Nächste" },
    bugsUrl: options.bugsUrl ?? "https://github.com/martins-ngene/naechste/issues",
    nextcloud: options.nextcloud ?? {
      min: NEXTCLOUD_STABLE,
      max: NEXTCLOUD_STABLE,
    },
    repositoryUrl: options.repositoryUrl ?? "",
  };
}
