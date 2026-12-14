<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Service;

use OCA\NaechsteConnector\AppInfo\Application;
use OCP\IAppConfig;
use OCP\Security\ISecureRandom;

/**
 * Holds this instance's connector key, the HMAC secret shared with the
 * Nächste web app. Only admins can read it (settings page).
 */
class KeyService {
	private const CONFIG_KEY = 'connector_key';
	private const KEY_LENGTH = 48;

	public function __construct(
		private IAppConfig $appConfig,
		private ISecureRandom $random,
	) {
	}

	/** The current key, created on first use. */
	public function getKey(): string {
		$key = $this->appConfig->getValueString(Application::APP_ID, self::CONFIG_KEY, '', lazy: true);
		return $key !== '' ? $key : $this->regenerate();
	}

	/** The key if one exists, without creating it. */
	public function findKey(): ?string {
		$key = $this->appConfig->getValueString(Application::APP_ID, self::CONFIG_KEY, '', lazy: true);
		return $key !== '' ? $key : null;
	}

	/** Replaces the key; requests signed with the old one stop working. */
	public function regenerate(): string {
		$key = 'nxk_' . $this->random->generate(self::KEY_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC);
		$this->appConfig->setValueString(Application::APP_ID, self::CONFIG_KEY, $key, lazy: true, sensitive: true);
		return $key;
	}
}
