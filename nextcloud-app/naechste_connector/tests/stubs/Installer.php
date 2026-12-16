<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OC;

/**
 * Test stand-in for Nextcloud's server-internal installer, which isn't part
 * of the public OCP package. Only the methods the connector calls.
 */
class Installer {
	public function getInstallPath(): ?string {
		return null;
	}

	public function isDownloaded(string $name): bool {
		return false;
	}

	public function installApp(string $appId, bool $forceEnable = false): string {
		return $appId;
	}
}
