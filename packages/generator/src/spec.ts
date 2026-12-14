import { z } from "zod";

/**
 * AppSpec: the structured description of a Nextcloud app.
 *
 * The language model only ever produces an AppSpec. Every file of the
 * generated app is rendered from it by deterministic templates, so the
 * spec is the single place where user intent enters the code.
 */

export const FIELD_TYPES = [
  "string",
  "text",
  "number",
  "boolean",
  "date",
  "datetime",
  "enum",
] as const;

export const VIEW_TYPES = ["list", "form", "detail"] as const;

/** Categories accepted by the Nextcloud App Store (info.xsd). */
export const APP_CATEGORIES = [
  "dashboard",
  "security",
  "customization",
  "files",
  "integration",
  "monitoring",
  "multimedia",
  "office",
  "organization",
  "social",
  "tools",
  "games",
  "search",
  "workflow",
  "ai",
] as const;

/** App ids that belong to Nextcloud server or widely used apps. */
export const RESERVED_APP_IDS = new Set([
  "admin_audit",
  "activity",
  "calendar",
  "circles",
  "cloud_federation_api",
  "comments",
  "contacts",
  "contactsinteraction",
  "core",
  "dashboard",
  "dav",
  "deck",
  "federatedfilesharing",
  "federation",
  "files",
  "files_external",
  "files_sharing",
  "files_trashbin",
  "files_versions",
  "forms",
  "groupfolders",
  "lookup_server_connector",
  "mail",
  "notes",
  "notifications",
  "oauth2",
  "photos",
  "provisioning_api",
  "settings",
  "spreed",
  "tables",
  "tasks",
  "text",
  "theming",
  "updatenotification",
  "user_ldap",
  "user_status",
  "viewer",
  "weather_status",
  "workflowengine",
]);

/**
 * Field names the generated code already uses, or that clash with
 * Nextcloud's Entity base class.
 */
export const RESERVED_FIELD_NAMES = new Set([
  "id",
  "userId",
  "createdAt",
  "updatedAt",
  "updatedFields",
  "fieldTypes",
  "data",
]);

const APP_ID_PATTERN = /^[a-z][a-z0-9_]*[a-z0-9]$/;
const FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
const ENTITY_NAME_PATTERN = /^[A-Z][a-zA-Z0-9]*$/;

const label = z.string().trim().min(1).max(60);

export const fieldSchema = z
  .object({
    name: z
      .string()
      .regex(FIELD_NAME_PATTERN, "must be lowerCamelCase (e.g. startDate)")
      .max(40),
    label,
    type: z.enum(FIELD_TYPES),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    description: z.string().trim().max(200).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === "enum") {
      if (!field.options || field.options.length < 2) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "enum fields need at least two options",
        });
      } else if (new Set(field.options).size !== field.options.length) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "enum options must be unique",
        });
      }
    } else if (field.options !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "only enum fields can have options",
      });
    }
    if (RESERVED_FIELD_NAMES.has(field.name)) {
      ctx.addIssue({
        code: "custom",
        path: ["name"],
        message: `"${field.name}" is reserved`,
      });
    }
  });

export const entitySchema = z
  .object({
    name: z
      .string()
      .regex(ENTITY_NAME_PATTERN, "must be PascalCase (e.g. LeaveRequest)")
      .max(30),
    label,
    labelPlural: label,
    fields: z.array(fieldSchema).min(1).max(20),
    /** Field shown as the title of a record in lists and widgets. */
    titleField: z.string(),
    /** Fields shown as columns in the list view (defaults to the first three). */
    listFields: z.array(z.string()).max(6).optional(),
    views: z
      .array(z.enum(VIEW_TYPES))
      .min(1)
      .default(["list", "form", "detail"]),
  })
  .superRefine((entity, ctx) => {
    const names = entity.fields.map((f) => f.name);
    const seen = new Set<string>();
    names.forEach((name, i) => {
      if (seen.has(name)) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", i, "name"],
          message: `duplicate field "${name}"`,
        });
      }
      seen.add(name);
    });
    if (!seen.has(entity.titleField)) {
      ctx.addIssue({
        code: "custom",
        path: ["titleField"],
        message: `unknown field "${entity.titleField}"`,
      });
    }
    entity.listFields?.forEach((name, i) => {
      if (!seen.has(name)) {
        ctx.addIssue({
          code: "custom",
          path: ["listFields", i],
          message: `unknown field "${name}"`,
        });
      }
    });
    if (new Set(entity.views).size !== entity.views.length) {
      ctx.addIssue({
        code: "custom",
        path: ["views"],
        message: "views must be unique",
      });
    }
  });

export const navigationItemSchema = z.object({
  entity: z.string(),
  label,
});

export const dashboardWidgetSchema = z.object({
  entity: z.string(),
  title: label,
});

export const appSpecSchema = z
  .object({
    appId: z
      .string()
      .min(3)
      .max(32)
      .regex(APP_ID_PATTERN, "must be snake_case, e.g. leave_requests"),
    name: label,
    summary: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(2000),
    category: z.enum(APP_CATEGORIES).default("organization"),
    entities: z.array(entitySchema).min(1).max(6),
    navigation: z.array(navigationItemSchema).max(10).optional(),
    dashboardWidget: dashboardWidgetSchema.optional(),
  })
  .superRefine((spec, ctx) => {
    if (RESERVED_APP_IDS.has(spec.appId)) {
      ctx.addIssue({
        code: "custom",
        path: ["appId"],
        message: `"${spec.appId}" is used by Nextcloud itself`,
      });
    }
    if (spec.appId.includes("__")) {
      ctx.addIssue({
        code: "custom",
        path: ["appId"],
        message: "must not contain double underscores",
      });
    }
    const entityNames = new Set<string>();
    spec.entities.forEach((entity, i) => {
      if (entityNames.has(entity.name)) {
        ctx.addIssue({
          code: "custom",
          path: ["entities", i, "name"],
          message: `duplicate entity "${entity.name}"`,
        });
      }
      entityNames.add(entity.name);
    });
    spec.navigation?.forEach((item, i) => {
      if (!entityNames.has(item.entity)) {
        ctx.addIssue({
          code: "custom",
          path: ["navigation", i, "entity"],
          message: `unknown entity "${item.entity}"`,
        });
      }
    });
    if (spec.dashboardWidget && !entityNames.has(spec.dashboardWidget.entity)) {
      ctx.addIssue({
        code: "custom",
        path: ["dashboardWidget", "entity"],
        message: `unknown entity "${spec.dashboardWidget.entity}"`,
      });
    }
  });

export type FieldType = (typeof FIELD_TYPES)[number];
export type ViewType = (typeof VIEW_TYPES)[number];
export type AppCategory = (typeof APP_CATEGORIES)[number];
export type FieldSpec = z.infer<typeof fieldSchema>;
export type EntitySpec = z.infer<typeof entitySchema>;
export type NavigationItem = z.infer<typeof navigationItemSchema>;
export type DashboardWidgetSpec = z.infer<typeof dashboardWidgetSchema>;
export type AppSpec = z.infer<typeof appSpecSchema>;
/** Input shape before defaults are applied. */
export type AppSpecInput = z.input<typeof appSpecSchema>;

export class SpecError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid app spec:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "SpecError";
    this.issues = issues;
  }
}

/** Parses and validates an AppSpec, throwing SpecError with readable issues. */
export function parseAppSpec(input: unknown): AppSpec {
  const result = appSpecSchema.safeParse(input);
  if (!result.success) {
    throw new SpecError(
      result.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      ),
    );
  }
  return result.data;
}

/** Navigation entries, falling back to one entry per entity. */
export function navigationFor(spec: AppSpec): NavigationItem[] {
  if (spec.navigation && spec.navigation.length > 0) return spec.navigation;
  return spec.entities.map((e) => ({ entity: e.name, label: e.labelPlural }));
}

/** List columns, falling back to the first three fields. */
export function listFieldsFor(entity: EntitySpec): string[] {
  if (entity.listFields && entity.listFields.length > 0) {
    return entity.listFields;
  }
  return entity.fields.slice(0, 3).map((f) => f.name);
}
