import {
  listFieldsFor,
  navigationFor,
  type AppSpec,
  type EntitySpec,
  type FieldSpec,
} from "../spec.js";
import {
  apiRouteName,
  apiSegment,
  appNamespace,
  columnName,
  controllerClass,
  entityClass,
  mapperClass,
  phpComment,
  phpString,
  serviceClass,
  tableName,
  widgetClass,
  xmlEscape,
} from "../naming.js";
import type { RenderContext } from "./context.js";
import { uiSpec } from "./frontend.js";

const HEADER = `<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
`;

const indent = (text: string, tabs: number) =>
  text
    .split("\n")
    .map((line) => (line ? "\t".repeat(tabs) + line : line))
    .join("\n");

/* ------------------------------------------------------------------ */
/* appinfo                                                             */
/* ------------------------------------------------------------------ */

export function renderInfoXml(spec: AppSpec, ctx: RenderContext): string {
  const nav = navigationFor(spec);
  const author = ctx.author;
  const authorAttrs = [
    author.email ? ` mail="${xmlEscape(author.email)}"` : "",
    author.homepage ? ` homepage="${xmlEscape(author.homepage)}"` : "",
  ].join("");
  const repo = ctx.repositoryUrl.replace(/\.git$/, "");
  const website = repo ? `\n\t<website>${xmlEscape(repo)}</website>` : "";
  const repository = repo ? `\n\t<repository type="git">${xmlEscape(repo)}.git</repository>` : "";
  const navigation =
    nav.length > 0
      ? `
	<navigations>
		<navigation>
			<id>${spec.appId}</id>
			<name>${xmlEscape(spec.name)}</name>
			<route>${spec.appId}.page.index</route>
			<icon>app.svg</icon>
			<type>link</type>
		</navigation>
	</navigations>`
      : "";
  return `<?xml version="1.0"?>
<!--
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<info xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
	  xsi:noNamespaceSchemaLocation="https://apps.nextcloud.com/schema/apps/info.xsd">
	<id>${spec.appId}</id>
	<name>${xmlEscape(spec.name)}</name>
	<summary>${xmlEscape(spec.summary)}</summary>
	<description><![CDATA[${spec.description.replace(/]]>/g, "]] >")}]]></description>
	<version>${ctx.version}</version>
	<licence>AGPL-3.0-or-later</licence>
	<author${authorAttrs}>${xmlEscape(author.name)}</author>
	<namespace>${appNamespace(spec)}</namespace>
	<category>${spec.category}</category>${website}
	<bugs>${xmlEscape(ctx.bugsUrl)}</bugs>${repository}
	<dependencies>
		<nextcloud min-version="${ctx.nextcloud.min}" max-version="${ctx.nextcloud.max}"/>
	</dependencies>${navigation}
</info>
`;
}

export function renderRoutes(spec: AppSpec): string {
  const ocs = spec.entities
    .map((entity) => {
      const name = apiRouteName(entity);
      const base = `/api/v1/${apiSegment(entity)}`;
      const id = `'requirements' => ['id' => '\\d+']`;
      return [
        `['name' => '${name}#index', 'url' => '${base}', 'verb' => 'GET'],`,
        `['name' => '${name}#show', 'url' => '${base}/{id}', 'verb' => 'GET', ${id}],`,
        `['name' => '${name}#create', 'url' => '${base}', 'verb' => 'POST'],`,
        `['name' => '${name}#update', 'url' => '${base}/{id}', 'verb' => 'PUT', ${id}],`,
        `['name' => '${name}#destroy', 'url' => '${base}/{id}', 'verb' => 'DELETE', ${id}],`,
      ].join("\n");
    })
    .join("\n");
  return `${HEADER}
/**
 * Page routes serve the Vue frontend. OCS routes are the JSON API used by
 * the frontend; they live under /ocs/v2.php/apps/${spec.appId}/api/v1/.
 */
return [
	'routes' => [
		['name' => 'page#index', 'url' => '/', 'verb' => 'GET'],
	],
	'ocs' => [
${indent(ocs, 2)}
	],
];
`;
}

/* ------------------------------------------------------------------ */
/* lib/AppInfo                                                          */
/* ------------------------------------------------------------------ */

export function renderApplication(spec: AppSpec): string {
  const ns = appNamespace(spec);
  const widget = spec.dashboardWidget
    ? spec.entities.find((e) => e.name === spec.dashboardWidget!.entity)
    : undefined;
  const uses = [
    widget ? `use OCA\\${ns}\\Dashboard\\${widgetClass(widget)};` : "",
    "use OCP\\AppFramework\\App;",
    "use OCP\\AppFramework\\Bootstrap\\IBootContext;",
    "use OCP\\AppFramework\\Bootstrap\\IBootstrap;",
    "use OCP\\AppFramework\\Bootstrap\\IRegistrationContext;",
  ]
    .filter(Boolean)
    .join("\n");
  const register = widget
    ? `\n\t\t$context->registerDashboardWidget(${widgetClass(widget)}::class);\n\t`
    : "";
  return `${HEADER}
namespace OCA\\${ns}\\AppInfo;

${uses}

class Application extends App implements IBootstrap {
	public const APP_ID = '${spec.appId}';

	public function __construct() {
		parent::__construct(self::APP_ID);
	}

	public function register(IRegistrationContext $context): void {${register}}

	public function boot(IBootContext $context): void {
	}
}
`;
}

/* ------------------------------------------------------------------ */
/* lib/Db                                                               */
/* ------------------------------------------------------------------ */

interface PhpFieldType {
  /** PHP type used in docblocks. */
  php: string;
  /** Entity::addType() type. */
  entityType: string;
  /** OCP\DB\Types constant used in the migration. */
  column: string;
  length?: number;
}

export function phpFieldType(field: FieldSpec): PhpFieldType {
  switch (field.type) {
    case "string":
      return { php: "string", entityType: "string", column: "STRING", length: 255 };
    case "text":
      return { php: "string", entityType: "string", column: "TEXT" };
    case "number":
      return { php: "float", entityType: "float", column: "FLOAT" };
    case "boolean":
      return { php: "bool", entityType: "boolean", column: "BOOLEAN" };
    case "date":
      return { php: "string", entityType: "string", column: "STRING", length: 10 };
    case "datetime":
      return { php: "string", entityType: "string", column: "STRING", length: 32 };
    case "enum":
      return { php: "string", entityType: "string", column: "STRING", length: 64 };
  }
}

const ucfirst = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function renderEntity(spec: AppSpec, entity: EntitySpec): string {
  const ns = appNamespace(spec);
  const methods = [
    " * @method string getUserId()",
    " * @method void setUserId(string $userId)",
    ...entity.fields.flatMap((f) => {
      const t = phpFieldType(f).php;
      return [
        ` * @method ${t}|null get${ucfirst(f.name)}()`,
        ` * @method void set${ucfirst(f.name)}(?${t} $${f.name})`,
      ];
    }),
    " * @method int getCreatedAt()",
    " * @method void setCreatedAt(int $createdAt)",
    " * @method int getUpdatedAt()",
    " * @method void setUpdatedAt(int $updatedAt)",
  ].join("\n");
  const props = [
    "protected $userId = '';",
    ...entity.fields.map((f) => `protected $${f.name} = null;`),
    "protected $createdAt = 0;",
    "protected $updatedAt = 0;",
  ].join("\n");
  const types = [
    "$this->addType('userId', Types::STRING);",
    ...entity.fields.map(
      (f) =>
        `$this->addType('${f.name}', Types::${phpFieldType(f).entityType.toUpperCase()});`,
    ),
    "$this->addType('createdAt', Types::BIGINT);",
    "$this->addType('updatedAt', Types::BIGINT);",
  ].join("\n");
  const json = [
    "'id' => $this->id,",
    ...entity.fields.map((f) => `'${f.name}' => $this->${f.name},`),
    "'createdAt' => $this->createdAt,",
    "'updatedAt' => $this->updatedAt,",
  ].join("\n");
  return `${HEADER}
namespace OCA\\${ns}\\Db;

use JsonSerializable;
use OCP\\AppFramework\\Db\\Entity;
use OCP\\DB\\Types;

/**
 * ${phpComment(entity.label)}, owned by a single user.
 *
${methods}
 */
class ${entityClass(entity)} extends Entity implements JsonSerializable {
${indent(props, 1)}

	public function __construct() {
${indent(types, 2)}
	}

	/**
	 * @return array<string, mixed>
	 */
	public function jsonSerialize(): array {
		return [
${indent(json, 3)}
		];
	}
}
`;
}

export function renderMapper(spec: AppSpec, entity: EntitySpec): string {
  const ns = appNamespace(spec);
  const cls = entityClass(entity);
  return `${HEADER}
namespace OCA\\${ns}\\Db;

use OCP\\AppFramework\\Db\\DoesNotExistException;
use OCP\\AppFramework\\Db\\MultipleObjectsReturnedException;
use OCP\\AppFramework\\Db\\QBMapper;
use OCP\\DB\\QueryBuilder\\IQueryBuilder;
use OCP\\IDBConnection;

/**
 * Every query is scoped to the owning user.
 *
 * @template-extends QBMapper<${cls}>
 */
class ${mapperClass(entity)} extends QBMapper {
	public const TABLE = '${tableName(spec, entity)}';

	public function __construct(IDBConnection $db) {
		parent::__construct($db, self::TABLE, ${cls}::class);
	}

	/**
	 * @throws DoesNotExistException
	 * @throws MultipleObjectsReturnedException
	 */
	public function find(int $id, string $userId): ${cls} {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)));
		return $this->findEntity($qb);
	}

	/**
	 * @return list<${cls}>
	 */
	public function findAll(string $userId, int $limit = 200, int $offset = 0): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->orderBy('id', 'DESC')
			->setMaxResults($limit)
			->setFirstResult($offset);
		return $this->findEntities($qb);
	}
}
`;
}

/* ------------------------------------------------------------------ */
/* lib/Migration                                                        */
/* ------------------------------------------------------------------ */

export function migrationClass(ctx: RenderContext): string {
  const v = ctx.version.split(".").map(Number);
  const versionPart = (v[0] ?? 1) * 1000 + (v[1] ?? 0) * 10 + (v[2] ?? 0);
  const d = ctx.date;
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
  return `Version${versionPart}Date${stamp}`;
}

export function renderMigration(spec: AppSpec, ctx: RenderContext): string {
  const ns = appNamespace(spec);
  const tables = spec.entities
    .map((entity) => {
      const table = tableName(spec, entity);
      const columns = entity.fields.map((f) => {
        const t = phpFieldType(f);
        const opts = ["'notnull' => false"];
        if (t.length) opts.push(`'length' => ${t.length}`);
        return { name: columnName(f.name), type: t.column, opts: opts.join(", ") };
      });
      const create = columns
        .map((c) => `$table->addColumn('${c.name}', Types::${c.type}, [${c.opts}]);`)
        .join("\n");
      // An app changed after it was installed keeps its table and data; add
      // the columns that are new. Columns are never dropped or retyped here.
      const add = columns
        .map((c) => `if (!$table->hasColumn('${c.name}')) {\n\t$table->addColumn('${c.name}', Types::${c.type}, [${c.opts}]);\n}`)
        .join("\n");
      return `if (!$schema->hasTable('${table}')) {
	$table = $schema->createTable('${table}');
	$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
	$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => 64]);
${indent(create, 1)}
	$table->addColumn('created_at', Types::BIGINT, ['notnull' => true]);
	$table->addColumn('updated_at', Types::BIGINT, ['notnull' => true]);
	$table->setPrimaryKey(['id']);
	$table->addIndex(['user_id'], '${table.slice(0, 50)}_uid');
} else {
	$table = $schema->getTable('${table}');
${indent(add, 1)}
}`;
    })
    .join("\n\n");
  return `${HEADER}
namespace OCA\\${ns}\\Migration;

use Closure;
use OCP\\DB\\ISchemaWrapper;
use OCP\\DB\\Types;
use OCP\\Migration\\IOutput;
use OCP\\Migration\\SimpleMigrationStep;

class ${migrationClass(ctx)} extends SimpleMigrationStep {
	/**
	 * @param Closure(): ISchemaWrapper $schemaClosure
	 * @param array<string, mixed> $options
	 */
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

${indent(tables, 2)}

		return $schema;
	}
}
`;
}

/* ------------------------------------------------------------------ */
/* lib/Exception, lib/Service                                           */
/* ------------------------------------------------------------------ */

export function renderNotFoundException(spec: AppSpec): string {
  return `${HEADER}
namespace OCA\\${appNamespace(spec)}\\Exception;

use Exception;

class NotFoundException extends Exception {
}
`;
}

export function renderValidationException(spec: AppSpec): string {
  return `${HEADER}
namespace OCA\\${appNamespace(spec)}\\Exception;

use Exception;

class ValidationException extends Exception {
	/**
	 * @param array<string, string> $errors field name => message
	 */
	public function __construct(
		private array $errors,
	) {
		parent::__construct('Some fields are invalid');
	}

	/**
	 * @return array<string, string>
	 */
	public function getErrors(): array {
		return $this->errors;
	}
}
`;
}

export function renderValidator(spec: AppSpec): string {
  return `${HEADER}
namespace OCA\\${appNamespace(spec)}\\Service;

use DateTimeImmutable;
use DateTimeInterface;
use InvalidArgumentException;

/**
 * Converts untrusted request values into the types stored in the database.
 * Every method returns null for null or empty input and throws
 * InvalidArgumentException with a user-facing message otherwise.
 */
final class Validator {
	public static function string(mixed $value, int $maxLength): ?string {
		if ($value === null) {
			return null;
		}
		if (!is_string($value) && !is_int($value) && !is_float($value)) {
			throw new InvalidArgumentException('must be text');
		}
		$value = trim((string)$value);
		if ($value === '') {
			return null;
		}
		if (mb_strlen($value) > $maxLength) {
			throw new InvalidArgumentException('must be at most ' . $maxLength . ' characters');
		}
		return $value;
	}

	public static function number(mixed $value): ?float {
		if ($value === null || $value === '') {
			return null;
		}
		if (is_bool($value) || !is_numeric($value)) {
			throw new InvalidArgumentException('must be a number');
		}
		$number = (float)$value;
		if (!is_finite($number)) {
			throw new InvalidArgumentException('must be a finite number');
		}
		return $number;
	}

	public static function boolean(mixed $value): ?bool {
		if ($value === null || $value === '') {
			return null;
		}
		if (is_bool($value)) {
			return $value;
		}
		if ($value === 1 || $value === '1' || $value === 'true') {
			return true;
		}
		if ($value === 0 || $value === '0' || $value === 'false') {
			return false;
		}
		throw new InvalidArgumentException('must be true or false');
	}

	public static function date(mixed $value): ?string {
		if ($value === null || $value === '') {
			return null;
		}
		if (!is_string($value) || preg_match('/^(\\d{4})-(\\d{2})-(\\d{2})$/', $value, $m) !== 1
			|| !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
			throw new InvalidArgumentException('must be a date in YYYY-MM-DD format');
		}
		return $value;
	}

	public static function datetime(mixed $value): ?string {
		if ($value === null || $value === '') {
			return null;
		}
		if (!is_string($value) || preg_match('/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}/', $value) !== 1) {
			throw new InvalidArgumentException('must be an ISO 8601 date and time');
		}
		try {
			return (new DateTimeImmutable($value))->format(DateTimeInterface::ATOM);
		} catch (\\Exception) {
			throw new InvalidArgumentException('must be an ISO 8601 date and time');
		}
	}

	/**
	 * @param list<string> $options
	 */
	public static function enum(mixed $value, array $options): ?string {
		if ($value === null || $value === '') {
			return null;
		}
		if (!is_string($value) || !in_array($value, $options, true)) {
			throw new InvalidArgumentException('must be one of: ' . implode(', ', $options));
		}
		return $value;
	}
}
`;
}

function validatorCall(field: FieldSpec, input: string): string {
  switch (field.type) {
    case "string":
      return `Validator::string(${input}, 255)`;
    case "text":
      return `Validator::string(${input}, 20000)`;
    case "number":
      return `Validator::number(${input})`;
    case "boolean":
      return `Validator::boolean(${input})`;
    case "date":
      return `Validator::date(${input})`;
    case "datetime":
      return `Validator::datetime(${input})`;
    case "enum":
      return `Validator::enum(${input}, [${(field.options ?? []).map(phpString).join(", ")}])`;
  }
}

export function renderService(spec: AppSpec, entity: EntitySpec): string {
  const ns = appNamespace(spec);
  const cls = entityClass(entity);
  const mapper = mapperClass(entity);
  const assign = entity.fields
    .map(
      (f) => `if (array_key_exists('${f.name}', $data)) {
	try {
		$entity->set${ucfirst(f.name)}(${validatorCall(f, `$data['${f.name}']`)});
	} catch (InvalidArgumentException $e) {
		$errors['${f.name}'] = ${phpString(f.label + " ")} . $e->getMessage();
	}
}`,
    )
    .join("\n");
  const required = entity.fields
    .filter((f) => f.required)
    .map(
      (f) => `if (!isset($errors['${f.name}']) && $entity->get${ucfirst(f.name)}() === null) {
	$errors['${f.name}'] = ${phpString(f.label + " is required")};
}`,
    )
    .join("\n");
  return `${HEADER}
namespace OCA\\${ns}\\Service;

use InvalidArgumentException;
use OCA\\${ns}\\Db\\${cls};
use OCA\\${ns}\\Db\\${mapper};
use OCA\\${ns}\\Exception\\NotFoundException;
use OCA\\${ns}\\Exception\\ValidationException;
use OCP\\AppFramework\\Db\\DoesNotExistException;
use OCP\\AppFramework\\Db\\MultipleObjectsReturnedException;
use OCP\\AppFramework\\Utility\\ITimeFactory;

class ${serviceClass(entity)} {
	public function __construct(
		private ${mapper} $mapper,
		private ITimeFactory $timeFactory,
	) {
	}

	/**
	 * @return list<${cls}>
	 */
	public function findAll(string $userId, int $limit = 200, int $offset = 0): array {
		return $this->mapper->findAll($userId, $limit, $offset);
	}

	/**
	 * @throws NotFoundException
	 */
	public function find(int $id, string $userId): ${cls} {
		try {
			return $this->mapper->find($id, $userId);
		} catch (DoesNotExistException|MultipleObjectsReturnedException) {
			throw new NotFoundException(${phpString(entity.label + " not found")});
		}
	}

	/**
	 * @param array<string, mixed> $data
	 * @throws ValidationException
	 */
	public function create(array $data, string $userId): ${cls} {
		$entity = new ${cls}();
		$entity->setUserId($userId);
		$this->apply($entity, $data);
		$now = $this->timeFactory->getTime();
		$entity->setCreatedAt($now);
		$entity->setUpdatedAt($now);
		return $this->mapper->insert($entity);
	}

	/**
	 * @param array<string, mixed> $data
	 * @throws NotFoundException
	 * @throws ValidationException
	 */
	public function update(int $id, array $data, string $userId): ${cls} {
		$entity = $this->find($id, $userId);
		$this->apply($entity, $data);
		$entity->setUpdatedAt($this->timeFactory->getTime());
		return $this->mapper->update($entity);
	}

	/**
	 * @throws NotFoundException
	 */
	public function delete(int $id, string $userId): ${cls} {
		$entity = $this->find($id, $userId);
		$this->mapper->delete($entity);
		return $entity;
	}

	/**
	 * Copies validated values from $data onto $entity. Keys that are not
	 * present are left unchanged, so the same code handles create and update.
	 *
	 * @param array<string, mixed> $data
	 * @throws ValidationException
	 */
	private function apply(${cls} $entity, array $data): void {
		$errors = [];

${indent(assign, 2)}
${required ? "\n" + indent(required, 2) + "\n" : ""}
		if ($errors !== []) {
			throw new ValidationException($errors);
		}
	}
}
`;
}

/* ------------------------------------------------------------------ */
/* lib/Controller                                                       */
/* ------------------------------------------------------------------ */

export function renderUiSpec(spec: AppSpec): string {
  return `${HEADER}
namespace OCA\\${appNamespace(spec)}\\AppInfo;

/**
 * Describes the app's entities and fields for the frontend. The prebuilt
 * Vue bundle renders its lists, forms and detail views from this data.
 */
final class UiSpec {
	public const JSON = ${phpString(JSON.stringify(uiSpec(spec)))};

	/**
	 * @return array<string, mixed>
	 */
	public static function get(): array {
		return json_decode(self::JSON, true, 512, JSON_THROW_ON_ERROR);
	}
}
`;
}

export function renderPageController(spec: AppSpec): string {
  const ns = appNamespace(spec);
  return `${HEADER}
namespace OCA\\${ns}\\Controller;

use OCA\\${ns}\\AppInfo\\Application;
use OCA\\${ns}\\AppInfo\\UiSpec;
use OCP\\AppFramework\\Controller;
use OCP\\AppFramework\\Http\\Attribute\\NoAdminRequired;
use OCP\\AppFramework\\Http\\Attribute\\NoCSRFRequired;
use OCP\\AppFramework\\Http\\Attribute\\OpenAPI;
use OCP\\AppFramework\\Http\\TemplateResponse;
use OCP\\AppFramework\\Services\\IInitialState;
use OCP\\IRequest;

class PageController extends Controller {
	public function __construct(
		IRequest $request,
		private IInitialState $initialState,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	/**
	 * Renders the app shell. A plain GET that only returns the page needs no
	 * CSRF token; every state-changing call goes through the OCS API.
	 */
	#[NoCSRFRequired]
	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	public function index(): TemplateResponse {
		$this->initialState->provideInitialState('spec', UiSpec::get());
		return new TemplateResponse(Application::APP_ID, 'main');
	}
}
`;
}

export function renderApiController(spec: AppSpec, entity: EntitySpec): string {
  const ns = appNamespace(spec);
  const cls = entityClass(entity);
  const service = serviceClass(entity);
  const label = phpComment(entity.labelPlural.toLowerCase());
  return `${HEADER}
namespace OCA\\${ns}\\Controller;

use OCA\\${ns}\\AppInfo\\Application;
use OCA\\${ns}\\Exception\\NotFoundException;
use OCA\\${ns}\\Exception\\ValidationException;
use OCA\\${ns}\\Service\\${service};
use OCP\\AppFramework\\Http;
use OCP\\AppFramework\\Http\\Attribute\\NoAdminRequired;
use OCP\\AppFramework\\Http\\Attribute\\UserRateLimit;
use OCP\\AppFramework\\Http\\DataResponse;
use OCP\\AppFramework\\OCSController;
use OCP\\IRequest;
use OCP\\IUserSession;

/**
 * JSON API for ${label}.
 *
 * OCS requests must carry the "OCS-APIRequest: true" header, which browsers
 * cannot send cross-site without a CORS preflight; together with Nextcloud's
 * session request token this is the CSRF protection for these routes.
 * Every call is scoped to the logged-in user.
 */
class ${controllerClass(entity)} extends OCSController {
	public function __construct(
		IRequest $request,
		private ${service} $service,
		private IUserSession $userSession,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	/**
	 * List the current user's ${label}
	 *
	 * @param int $limit Maximum number of items (1-500)
	 * @param int $offset Number of items to skip
	 * @return DataResponse<Http::STATUS_OK, list<${cls}>, array{}>
	 *
	 * 200: Items returned
	 */
	#[NoAdminRequired]
	public function index(int $limit = 200, int $offset = 0): DataResponse {
		$limit = max(1, min($limit, 500));
		return new DataResponse($this->service->findAll($this->userId(), $limit, max(0, $offset)));
	}

	/**
	 * Get one item
	 *
	 * @return DataResponse<Http::STATUS_OK, ${cls}, array{}>|DataResponse<Http::STATUS_NOT_FOUND, array{message: string}, array{}>
	 *
	 * 200: Item returned
	 * 404: Item not found
	 */
	#[NoAdminRequired]
	public function show(int $id): DataResponse {
		try {
			return new DataResponse($this->service->find($id, $this->userId()));
		} catch (NotFoundException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_NOT_FOUND);
		}
	}

	/**
	 * Create an item
	 *
	 * @param array<string, mixed> $data Field values
	 * @return DataResponse<Http::STATUS_CREATED, ${cls}, array{}>|DataResponse<Http::STATUS_BAD_REQUEST, array{message: string, errors: array<string, string>}, array{}>
	 *
	 * 201: Item created
	 * 400: Invalid field values
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 60, period: 60)]
	public function create(array $data = []): DataResponse {
		try {
			return new DataResponse($this->service->create($data, $this->userId()), Http::STATUS_CREATED);
		} catch (ValidationException $e) {
			return new DataResponse(['message' => $e->getMessage(), 'errors' => $e->getErrors()], Http::STATUS_BAD_REQUEST);
		}
	}

	/**
	 * Update an item
	 *
	 * @param array<string, mixed> $data Field values to change
	 * @return DataResponse<Http::STATUS_OK, ${cls}, array{}>|DataResponse<Http::STATUS_BAD_REQUEST, array{message: string, errors: array<string, string>}, array{}>|DataResponse<Http::STATUS_NOT_FOUND, array{message: string}, array{}>
	 *
	 * 200: Item updated
	 * 400: Invalid field values
	 * 404: Item not found
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 120, period: 60)]
	public function update(int $id, array $data = []): DataResponse {
		try {
			return new DataResponse($this->service->update($id, $data, $this->userId()));
		} catch (ValidationException $e) {
			return new DataResponse(['message' => $e->getMessage(), 'errors' => $e->getErrors()], Http::STATUS_BAD_REQUEST);
		} catch (NotFoundException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_NOT_FOUND);
		}
	}

	/**
	 * Delete an item
	 *
	 * @return DataResponse<Http::STATUS_OK, ${cls}, array{}>|DataResponse<Http::STATUS_NOT_FOUND, array{message: string}, array{}>
	 *
	 * 200: Item deleted
	 * 404: Item not found
	 */
	#[NoAdminRequired]
	public function destroy(int $id): DataResponse {
		try {
			return new DataResponse($this->service->delete($id, $this->userId()));
		} catch (NotFoundException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_NOT_FOUND);
		}
	}

	private function userId(): string {
		$user = $this->userSession->getUser();
		if ($user === null) {
			// Unreachable: routes without #[PublicPage] require a logged-in user.
			throw new \\RuntimeException('No user in session');
		}
		return $user->getUID();
	}
}
`;
}

/* ------------------------------------------------------------------ */
/* lib/Dashboard                                                        */
/* ------------------------------------------------------------------ */

export function renderWidget(spec: AppSpec, entity: EntitySpec): string {
  const ns = appNamespace(spec);
  const widget = spec.dashboardWidget!;
  const titleField = entity.fields.find((f) => f.name === entity.titleField)!;
  const subtitleField = listFieldsFor(entity)
    .filter((n) => n !== entity.titleField)
    .map((n) => entity.fields.find((f) => f.name === n)!)[0];
  const getter = (f: FieldSpec) => `$item->get${ucfirst(f.name)}()`;
  const subtitle = subtitleField
    ? `$this->format(${getter(subtitleField)})`
    : "''";
  return `${HEADER}
namespace OCA\\${ns}\\Dashboard;

use OCA\\${ns}\\AppInfo\\Application;
use OCA\\${ns}\\Service\\${serviceClass(entity)};
use OCP\\Dashboard\\IAPIWidget;
use OCP\\Dashboard\\IAPIWidgetV2;
use OCP\\Dashboard\\IIconWidget;
use OCP\\Dashboard\\Model\\WidgetItem;
use OCP\\Dashboard\\Model\\WidgetItems;
use OCP\\IURLGenerator;

/**
 * Lists the user's latest ${phpComment(entity.labelPlural.toLowerCase())} on the Nextcloud dashboard.
 */
class ${widgetClass(entity)} implements IAPIWidget, IAPIWidgetV2, IIconWidget {
	public function __construct(
		private ${serviceClass(entity)} $service,
		private IURLGenerator $urlGenerator,
	) {
	}

	public function getId(): string {
		return Application::APP_ID . '-${apiSegment(entity)}';
	}

	public function getTitle(): string {
		return ${phpString(widget.title)};
	}

	public function getOrder(): int {
		return 50;
	}

	public function getIconClass(): string {
		return 'icon-' . Application::APP_ID;
	}

	public function getIconUrl(): string {
		return $this->urlGenerator->getAbsoluteURL(
			$this->urlGenerator->imagePath(Application::APP_ID, 'app-dark.svg')
		);
	}

	public function getUrl(): ?string {
		return $this->urlGenerator->linkToRouteAbsolute(Application::APP_ID . '.page.index');
	}

	public function load(): void {
	}

	/**
	 * @return list<WidgetItem>
	 */
	public function getItems(string $userId, ?string $since = null, int $limit = 7): array {
		$link = $this->getUrl() ?? '';
		$icon = $this->getIconUrl();
		$items = [];
		foreach ($this->service->findAll($userId, max(1, min($limit, 30))) as $item) {
			$title = $this->format(${getter(titleField)});
			$items[] = new WidgetItem(
				$title !== '' ? $title : ${phpString(entity.label + " #")} . $item->getId(),
				${subtitle},
				$link,
				$icon,
				(string)$item->getId(),
			);
		}
		return $items;
	}

	public function getItemsV2(string $userId, ?string $since = null, int $limit = 7): WidgetItems {
		return new WidgetItems(
			$this->getItems($userId, $since, $limit),
			${phpString(`No ${entity.labelPlural.toLowerCase()} yet`)},
		);
	}

	private function format(mixed $value): string {
		if ($value === null) {
			return '';
		}
		if (is_bool($value)) {
			return $value ? 'Yes' : 'No';
		}
		return (string)$value;
	}
}
`;
}

export function renderTemplate(spec: AppSpec): string {
  const ns = appNamespace(spec);
  return `${HEADER}
use OCA\\${ns}\\AppInfo\\Application;
use OCP\\Util;

Util::addScript(Application::APP_ID, Application::APP_ID . '-main');
Util::addStyle(Application::APP_ID, Application::APP_ID . '-main');

?>

<div id="naechste-app" data-app-id="<?php p(Application::APP_ID); ?>"></div>
`;
}
