import {
  APP_CATEGORIES,
  FIELD_TYPES,
  SpecError,
  VIEW_TYPES,
  parseAppSpec,
  type AppSpec,
} from "./spec.js";

/**
 * Prompt -> AppSpec, using OpenAI structured outputs.
 *
 * The model is constrained to a JSON schema, then the result is validated
 * again with zod. If validation fails, the model gets one chance to repair
 * its answer using the validation messages.
 */

export interface TokenUsage {
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface PromptToSpecOptions {
  apiKey: string;
  model?: string;
  /** Upper bound on completion tokens per request. */
  maxTokens?: number;
  /** Number of repair attempts after a failed validation. */
  repairAttempts?: number;
  baseUrl?: string;
  fetch?: typeof fetch;
  logger?: (message: string, data?: Record<string, unknown>) => void;
  signal?: AbortSignal;
}

export interface PromptToSpecResult {
  spec: AppSpec;
  usage: TokenUsage;
}

export const DEFAULT_MODEL = "gpt-4.1";
export const DEFAULT_MAX_TOKENS = 4000;
export const MAX_PROMPT_LENGTH = 2000;

const nullable = (schema: Record<string, unknown>) => ({
  anyOf: [schema, { type: "null" }],
});

const fieldJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "label", "type", "required", "options", "description"],
  properties: {
    name: { type: "string", description: "lowerCamelCase, e.g. startDate" },
    label: { type: "string", description: "Human label, max 60 chars" },
    type: { type: "string", enum: [...FIELD_TYPES] },
    required: { type: "boolean" },
    options: nullable({
      type: "array",
      items: { type: "string" },
      description: "Only for enum fields: 2-20 short options",
    }),
    description: nullable({ type: "string" }),
  },
} as const;

const entityJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "name",
    "label",
    "labelPlural",
    "fields",
    "titleField",
    "listFields",
    "views",
  ],
  properties: {
    name: { type: "string", description: "PascalCase, e.g. LeaveRequest" },
    label: { type: "string", description: "Singular, e.g. Leave request" },
    labelPlural: { type: "string", description: "Plural, e.g. Leave requests" },
    fields: { type: "array", items: fieldJsonSchema },
    titleField: {
      type: "string",
      description: "Name of the field used as a record's title",
    },
    listFields: nullable({
      type: "array",
      items: { type: "string" },
      description: "Up to 6 field names shown as list columns",
    }),
    views: {
      type: "array",
      items: { type: "string", enum: [...VIEW_TYPES] },
    },
  },
} as const;

export const APP_SPEC_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "appId",
    "name",
    "summary",
    "description",
    "category",
    "entities",
    "navigation",
    "dashboardWidget",
  ],
  properties: {
    appId: {
      type: "string",
      description:
        "snake_case Nextcloud app id, 3-32 chars, distinctive (e.g. leave_desk, not leave)",
    },
    name: { type: "string" },
    summary: { type: "string", description: "One sentence, max 120 chars" },
    description: { type: "string", description: "A short paragraph" },
    category: { type: "string", enum: [...APP_CATEGORIES] },
    entities: { type: "array", items: entityJsonSchema },
    navigation: nullable({
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["entity", "label"],
        properties: {
          entity: { type: "string" },
          label: { type: "string" },
        },
      },
    }),
    dashboardWidget: nullable({
      type: "object",
      additionalProperties: false,
      required: ["entity", "title"],
      properties: {
        entity: { type: "string" },
        title: { type: "string" },
      },
    }),
  },
} as const;

export const SYSTEM_PROMPT = `You design Nextcloud apps. Turn the user's request into an app spec.

Rules:
- Model the data as 1 to 4 entities. Each entity is stored per user; never add a user, owner, id, createdAt or updatedAt field, the platform adds those.
- Field names are lowerCamelCase, entity names PascalCase. Field types: string (short text), text (long text), number, boolean, date, datetime, enum (with 2-20 options).
- Mark a field required only when a record makes no sense without it.
- A status the user cannot edit themselves is still an enum field; give it a sensible first option such as "pending".
- titleField must be a short string or enum field that identifies a record.
- appId must be snake_case, 3-32 characters, specific to this app, and not the id of a core Nextcloud app (files, calendar, deck, tasks, notes, forms, tables...).
- Add a dashboardWidget for the main entity when a quick overview is useful, otherwise null.
- Labels are short, sentence case, in English unless the user writes in another language.`;

interface ChatCompletionResponse {
  model: string;
  choices: Array<{
    finish_reason: string;
    message: { content: string | null; refusal?: string | null };
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

/** Recursively drops null values so optional zod fields fall back to defaults. */
export function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== null)
        .map(([k, v]) => [k, stripNulls(v)]),
    );
  }
  return value;
}

export const EDIT_SYSTEM_PROMPT = `${SYSTEM_PROMPT}

You are now changing an existing app. You get its current spec and one change request.
- Apply only the requested change; keep everything else exactly as it is.
- Keep appId unchanged. Keep existing entity and field names unless the change asks to rename them, so stored data still fits.
- Return the whole updated spec, not a diff.`;

export const MAX_INSTRUCTION_LENGTH = 500;

function checkText(value: string, what: string, max: number): string {
  const text = value.trim();
  if (!text) throw new Error(`${what} is empty`);
  if (text.length > max) {
    throw new Error(`${what} is longer than ${max} characters`);
  }
  return text;
}

export async function promptToSpec(
  prompt: string,
  options: PromptToSpecOptions,
): Promise<PromptToSpecResult> {
  const text = checkText(prompt, "Prompt", MAX_PROMPT_LENGTH);
  return requestSpec(
    [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: text },
    ],
    options,
  );
}

/**
 * Existing spec + a change in plain words ("add a due date field") -> the
 * updated spec. The app id never changes, so an installed app is updated in
 * place rather than installed twice.
 */
export async function editSpec(
  spec: AppSpec,
  instruction: string,
  options: PromptToSpecOptions,
): Promise<PromptToSpecResult> {
  const text = checkText(instruction, "Change request", MAX_INSTRUCTION_LENGTH);
  const current = parseAppSpec(spec);
  return requestSpec(
    [
      { role: "system", content: EDIT_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Current spec:\n${JSON.stringify(current)}\n\nChange request: ${text}`,
      },
    ],
    options,
    (value) =>
      value && typeof value === "object"
        ? { ...(value as Record<string, unknown>), appId: current.appId }
        : value,
  );
}

async function requestSpec(
  messages: Array<{ role: string; content: string }>,
  options: PromptToSpecOptions,
  adjust: (value: unknown) => unknown = (value) => value,
): Promise<PromptToSpecResult> {
  const model = options.model ?? DEFAULT_MODEL;
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  const repairAttempts = options.repairAttempts ?? 1;
  const doFetch = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? "https://api.openai.com/v1";
  const log = options.logger ?? (() => {});

  const usage: TokenUsage = {
    model,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };

  for (let attempt = 0; attempt <= repairAttempts; attempt++) {
    const response = await doFetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        max_completion_tokens: maxTokens,
        temperature: 0.2,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "app_spec",
            strict: true,
            schema: APP_SPEC_JSON_SCHEMA,
          },
        },
      }),
      signal: options.signal,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `OpenAI request failed (${response.status}): ${body.slice(0, 300)}`,
      );
    }

    const data = (await response.json()) as ChatCompletionResponse;
    usage.model = data.model;
    usage.promptTokens += data.usage?.prompt_tokens ?? 0;
    usage.completionTokens += data.usage?.completion_tokens ?? 0;
    usage.totalTokens += data.usage?.total_tokens ?? 0;
    log("openai usage", { attempt, ...usage });

    const choice = data.choices[0];
    if (!choice) throw new Error("OpenAI returned no choices");
    if (choice.message.refusal) {
      throw new Error(`The model refused: ${choice.message.refusal}`);
    }
    if (choice.finish_reason === "length") {
      throw new Error(
        `The spec did not fit in ${maxTokens} tokens; try a smaller app`,
      );
    }
    const content = choice.message.content ?? "";

    try {
      const spec = parseAppSpec(adjust(stripNulls(JSON.parse(content))));
      return { spec, usage };
    } catch (error) {
      if (!(error instanceof SpecError) || attempt === repairAttempts) {
        throw error;
      }
      log("spec failed validation, asking the model to repair it", {
        issues: error.issues,
      });
      messages.push(
        { role: "assistant", content },
        {
          role: "user",
          content: `That spec is invalid:\n${error.issues.join("\n")}\nReturn a corrected spec.`,
        },
      );
    }
  }

  throw new Error("unreachable");
}
