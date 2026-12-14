import { PREBUILT_FILES, STATIC_FILES } from "../static.generated.js";
import { appNamespace } from "../naming.js";
import { parseAppSpec, type AppSpecInput } from "../spec.js";
import { resolveContext, type RenderOptions } from "./context.js";
import { renderComposerJson, renderPackageJson } from "./frontend.js";
import {
  migrationClass,
  renderApiController,
  renderApplication,
  renderEntity,
  renderInfoXml,
  renderMapper,
  renderMigration,
  renderNotFoundException,
  renderPageController,
  renderRoutes,
  renderService,
  renderTemplate,
  renderUiSpec,
  renderValidationException,
  renderValidator,
  renderWidget,
} from "./php.js";
import { renderReadme } from "./readme.js";
import {
  controllerClass,
  entityClass,
  mapperClass,
  serviceClass,
  widgetClass,
} from "../naming.js";

/** Package name the prebuilt bundle was built under (see scripts/build-frontend.mjs). */
const PREBUILT_APP_NAME = "naechste_app";

export interface GeneratedFile {
  path: string;
  contents: string;
}

/**
 * Renders a complete Nextcloud app from a spec. Pure and deterministic:
 * the same spec and options always give the same files.
 */
export function specToFiles(
  input: AppSpecInput,
  options: RenderOptions = {},
): GeneratedFile[] {
  const spec = parseAppSpec(input);
  const ctx = resolveContext(options);
  const ns = appNamespace(spec);
  const files: Record<string, string> = { ...STATIC_FILES };

  files["appinfo/info.xml"] = renderInfoXml(spec, ctx);
  files["appinfo/routes.php"] = renderRoutes(spec);
  files["lib/AppInfo/Application.php"] = renderApplication(spec);
  files["lib/AppInfo/UiSpec.php"] = renderUiSpec(spec);
  files["lib/Controller/PageController.php"] = renderPageController(spec);
  files["lib/Exception/NotFoundException.php"] = renderNotFoundException(spec);
  files["lib/Exception/ValidationException.php"] = renderValidationException(spec);
  files["lib/Service/Validator.php"] = renderValidator(spec);
  files[`lib/Migration/${migrationClass(ctx)}.php`] = renderMigration(spec, ctx);

  for (const entity of spec.entities) {
    files[`lib/Db/${entityClass(entity)}.php`] = renderEntity(spec, entity);
    files[`lib/Db/${mapperClass(entity)}.php`] = renderMapper(spec, entity);
    files[`lib/Service/${serviceClass(entity)}.php`] = renderService(spec, entity);
    files[`lib/Controller/${controllerClass(entity)}.php`] = renderApiController(spec, entity);
  }

  if (spec.dashboardWidget) {
    const entity = spec.entities.find((e) => e.name === spec.dashboardWidget!.entity)!;
    files[`lib/Dashboard/${widgetClass(entity)}.php`] = renderWidget(spec, entity);
  }

  files["templates/main.php"] = renderTemplate(spec);
  // The prebuilt frontend bundle, so the app runs without an npm build.
  for (const [path, contents] of Object.entries(PREBUILT_FILES)) {
    files[path.replace("__APP_ID__", spec.appId)] = contents.replaceAll(PREBUILT_APP_NAME, spec.appId);
  }
  files["package.json"] = renderPackageJson(spec, ctx);
  files["composer.json"] = renderComposerJson(spec, ns);
  files["README.md"] = renderReadme(spec, ctx);

  return Object.entries(files)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, contents]) => ({ path, contents }));
}
