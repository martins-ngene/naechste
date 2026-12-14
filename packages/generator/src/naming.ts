import type { AppSpec, EntitySpec } from "./spec.js";

/** Splits camelCase, PascalCase, snake_case and kebab-case into lowercase words. */
export function words(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

export const snakeCase = (input: string) => words(input).join("_");
export const kebabCase = (input: string) => words(input).join("-");
export const pascalCase = (input: string) =>
  words(input)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("");
export const camelCase = (input: string) => {
  const p = pascalCase(input);
  return p[0]!.toLowerCase() + p.slice(1);
};

/** PHP namespace segment for the app, e.g. leave_desk -> LeaveDesk. */
export const appNamespace = (spec: AppSpec) => pascalCase(spec.appId);

export const MAX_TABLE_NAME_LENGTH = 40;

/** Database table (without the oc_ prefix), e.g. leave_desk_leave_request. */
export function tableName(spec: AppSpec, entity: EntitySpec): string {
  const entityPart = snakeCase(entity.name);
  const full = `${spec.appId}_${entityPart}`;
  if (full.length <= MAX_TABLE_NAME_LENGTH) return full;
  const appPart = spec.appId.slice(0, 15).replace(/_+$/, "");
  return `${appPart}_${entityPart}`.slice(0, MAX_TABLE_NAME_LENGTH).replace(/_+$/, "");
}

/** Column name for a field, matching Nextcloud's Entity property mapping. */
export const columnName = (fieldName: string) => snakeCase(fieldName);

/** URL segment for the entity's API, e.g. LeaveRequest -> leave-request. */
export const apiSegment = (entity: EntitySpec) => kebabCase(entity.name);

/** Route name prefix for the entity's API controller, e.g. leave_request_api. */
export const apiRouteName = (entity: EntitySpec) =>
  `${snakeCase(entity.name)}_api`;

export const entityClass = (entity: EntitySpec) => entity.name;
export const mapperClass = (entity: EntitySpec) => `${entity.name}Mapper`;
export const serviceClass = (entity: EntitySpec) => `${entity.name}Service`;
export const controllerClass = (entity: EntitySpec) =>
  `${entity.name}ApiController`;
export const widgetClass = (entity: EntitySpec) => `${entity.name}Widget`;

/** PHP single-quoted string literal. */
export function phpString(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** Escapes text for XML element content and attribute values. */
export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Escapes text for use inside a PHP doc comment or line comment. */
export function phpComment(value: string): string {
  return value.replace(/\*\//g, "* /").replace(/[\r\n]+/g, " ");
}
