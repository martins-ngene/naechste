/**
 * Generator pipeline: prompt -> app spec -> Nextcloud app files.
 * The real implementation lands in a later milestone.
 */

export interface AppSpec {
  /** Nextcloud app id, e.g. "receipt_extractor". */
  id: string;
  name: string;
  summary: string;
}

export interface GeneratedFile {
  path: string;
  contents: string;
}

export async function promptToSpec(_prompt: string): Promise<AppSpec> {
  throw new Error("promptToSpec is not implemented yet");
}

export async function specToFiles(_spec: AppSpec): Promise<GeneratedFile[]> {
  throw new Error("specToFiles is not implemented yet");
}
