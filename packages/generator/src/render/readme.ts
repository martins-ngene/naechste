import { apiSegment, tableName } from "../naming.js";
import type { AppSpec } from "../spec.js";
import type { RenderContext } from "./context.js";

export function renderReadme(spec: AppSpec, ctx: RenderContext): string {
  const entities = spec.entities
    .map((entity) => {
      const base = `/ocs/v2.php/apps/${spec.appId}/api/v1/${apiSegment(entity)}`;
      const fields = entity.fields
        .map(
          (f) =>
            `| \`${f.name}\` | ${f.label} | ${f.type}${f.options ? ` (${f.options.join(", ")})` : ""} | ${f.required ? "yes" : "no"} |`,
        )
        .join("\n");
      return `### ${entity.labelPlural}

Stored in \`oc_${tableName(spec, entity)}\`, one row per record, owned by the user who created it.

| Field | Label | Type | Required |
| --- | --- | --- | --- |
${fields}

| Method | Path | Body |
| --- | --- | --- |
| GET | \`${base}\` | |
| GET | \`${base}/{id}\` | |
| POST | \`${base}\` | \`{ "data": { ...fields } }\` |
| PUT | \`${base}/{id}\` | \`{ "data": { ...fields } }\` |
| DELETE | \`${base}/{id}\` | |
`;
    })
    .join("\n");

  return `# ${spec.name}

${spec.summary}

${spec.description}

Supports Nextcloud ${ctx.nextcloud.min === ctx.nextcloud.max ? ctx.nextcloud.min : `${ctx.nextcloud.min} to ${ctx.nextcloud.max}`}.

## Install

Build the frontend, then copy the app into your Nextcloud's \`custom_apps\` folder:

\`\`\`bash
npm ci
npm run build
cp -r . /path/to/nextcloud/custom_apps/${spec.appId}
sudo -u www-data php occ app:enable ${spec.appId}
\`\`\`

## API

All endpoints need a logged-in user (session or app password) and the
\`OCS-APIRequest: true\` header. Add \`Accept: application/json\` to get JSON.

${entities}
## Development

- \`lib/\` holds the PHP backend: entities and mappers in \`Db/\`, validation in \`Service/\`, the JSON API in \`Controller/\`.
- \`src/\` holds the Vue 3 frontend built with \`@nextcloud/vue\`. \`src/spec.ts\` describes the data; the components in \`src/components\` render it.
- \`npm run watch\` rebuilds the frontend on change.

## License

AGPL-3.0-or-later. Generated with [Nächste](https://github.com/martins-ngene/naechste).
`;
}
