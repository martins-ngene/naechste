<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Controller;

use OCA\NaechsteConnector\AppInfo\Application;
use OCA\NaechsteConnector\Service\KeyService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;

/** Admin-only (no NoAdminRequired attribute): replaces the connector key. */
#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class SettingsController extends Controller {
	public function __construct(
		IRequest $request,
		private KeyService $keys,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	public function regenerateKey(): JSONResponse {
		return new JSONResponse(['key' => $this->keys->regenerate()]);
	}
}
