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

The frontend is already built (\`js/\`, \`css/\`). Copy the app into your
Nextcloud's \`custom_apps\` folder and enable it:

\`\`\`bash
cp -r . /path/to/nextcloud/custom_apps/${spec.appId}
sudo -u www-data php occ app:enable ${spec.appId}
\`\`\`

## API

All endpoints need a logged-in user (session or app password) and the
\`OCS-APIRequest: true\` header. Add \`Accept: application/json\` to get JSON.

${entities}
## Development

- \`lib/\` holds the PHP backend: entities and mappers in \`Db/\`, validation in \`Service/\`, the JSON API in \`Controller/\`.
- \`src/\` holds the Vue 3 frontend built with \`@nextcloud/vue\`. It renders the entities and fields described in \`lib/AppInfo/UiSpec.php\`, which the page passes to it as initial state.
- To change the frontend, run \`npm ci\`, then \`npm run build\` (or \`npm run watch\`).

## License

AGPL-3.0-or-later. Generated with [Nächste](https://github.com/martins-ngene/naechste).
`;
}
