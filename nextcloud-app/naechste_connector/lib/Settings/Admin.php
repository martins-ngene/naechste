<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Settings;

use OCA\NaechsteConnector\AppInfo\Application;
use OCA\NaechsteConnector\Service\AppInstaller;
use OCA\NaechsteConnector\Service\KeyService;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IURLGenerator;
use OCP\Settings\ISettings;
use OCP\Util;

/** Shows the Nextcloud URL and connector key to paste into Nächste. */
class Admin implements ISettings {
	public function __construct(
		private KeyService $keys,
		private AppInstaller $installer,
		private IURLGenerator $urlGenerator,
	) {
	}

	public function getForm(): TemplateResponse {
		Util::addScript(Application::APP_ID, 'admin');
		return new TemplateResponse(Application::APP_ID, 'admin', [
			'url' => rtrim($this->urlGenerator->getAbsoluteURL('/'), '/'),
			'key' => $this->keys->getKey(),
			'apps' => $this->installer->managedApps(),
			'regenerateUrl' => $this->urlGenerator->linkToRoute(Application::APP_ID . '.settings.regenerate_key'),
		]);
	}

	public function getSection(): string {
		return 'additional';
	}

	public function getPriority(): int {
		return 50;
	}
}
