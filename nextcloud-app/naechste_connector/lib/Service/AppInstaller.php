<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Service;

use OC\Installer;
use OCA\NaechsteConnector\AppInfo\Application;
use OCA\NaechsteConnector\Exception\RequestException;
use OCP\App\IAppManager;
use OCP\IAppConfig;
use OCP\ITempManager;
use OCP\IURLGenerator;
use Psr\Log\LoggerInterface;

/**
 * Writes a generated app into the writable apps folder, then installs (or
 * upgrades) and enables it.
 *
 * Only apps this connector installed itself can be replaced; shipped apps,
 * App Store apps and anything else already on disk are left alone.
 */
class AppInstaller {
	public const MAX_FILES = 500;
	public const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
	private const MANAGED_APPS = 'managed_apps';
	private const APP_ID_PATTERN = '/^[a-z][a-z0-9_]{2,62}$/';
	private const SEGMENT_PATTERN = '/^[A-Za-z0-9_][A-Za-z0-9._-]*$|^\.[A-Za-z0-9_][A-Za-z0-9._-]*$/';

	public function __construct(
		private IAppManager $appManager,
		private Installer $installer,
		private IAppConfig $appConfig,
		private ITempManager $tempManager,
		private IURLGenerator $urlGenerator,
		private LoggerInterface $logger,
	) {
	}

	/** @return list<string> app ids installed by this connector */
	public function managedApps(): array {
		$apps = $this->appConfig->getValueArray(Application::APP_ID, self::MANAGED_APPS, [], lazy: true);
		return array_values(array_filter($apps, 'is_string'));
	}

	/**
	 * @param array<array-key, mixed> $payload decoded request body: {appId, files: [{path, contents}]}
	 * @return array{appId: string, version: string, action: 'installed'|'updated', url: string}
	 * @throws RequestException
	 */
	public function install(array $payload): array {
		[$appId, $files] = $this->parsePayload($payload);
		$this->checkInfoXml($appId, $files['appinfo/info.xml']);

		$managed = $this->managedApps();
		$isUpdate = in_array($appId, $managed, true);
		if ($appId === Application::APP_ID || $this->appManager->isShipped($appId)) {
			throw new RequestException("\"$appId\" belongs to Nextcloud and cannot be replaced.", 409);
		}

		$installPath = $this->installer->getInstallPath();
		if ($installPath === null) {
			throw new RequestException('This Nextcloud has no writable apps folder (see apps_paths in config.php).', 500);
		}
		$target = $installPath . '/' . $appId;
		if (!$isUpdate && $this->existsAnywhere($appId)) {
			throw new RequestException("An app called \"$appId\" is already installed and was not installed by Nächste. Rename the app and try again.", 409);
		}

		$staging = $this->stage($files);
		try {
			if (is_dir($target)) {
				$this->removeDirectory($target);
			}
			$this->copyDirectory($staging, $target);
		} finally {
			$this->removeDirectory($staging);
		}
		$this->invalidateOpcache($target);
		$this->appManager->clearAppsCache();

		if (!$isUpdate) {
			// Record ownership before installing so a failed install can be retried.
			$this->appConfig->setValueArray(Application::APP_ID, self::MANAGED_APPS, array_values(array_unique([...$managed, $appId])), lazy: true);
		}

		try {
			if ($isUpdate && $this->appManager->isInstalled($appId)) {
				$this->appManager->upgradeApp($appId);
			} else {
				$this->installer->installApp($appId);
			}
			$this->appManager->enableApp($appId);
		} catch (\Throwable $e) {
			$this->logger->error('Installing {app} failed', ['app' => $appId, 'exception' => $e]);
			throw new RequestException("Nextcloud could not install \"$appId\": " . $e->getMessage(), 500);
		}

		return [
			'appId' => $appId,
			'version' => $this->appManager->getAppVersion($appId, false),
			'action' => $isUpdate ? 'updated' : 'installed',
			'url' => $this->appUrl($appId),
		];
	}

	/**
	 * @param array<array-key, mixed> $payload
	 * @return array{0: string, 1: array<string, string>}
	 * @throws RequestException
	 */
	private function parsePayload(array $payload): array {
		$appId = $payload['appId'] ?? null;
		if (!is_string($appId) || !preg_match(self::APP_ID_PATTERN, $appId)) {
			throw new RequestException('appId must be a Nextcloud app id (lowercase letters, digits and underscores).');
		}
		$list = $payload['files'] ?? null;
		if (!is_array($list) || $list === [] || count($list) > self::MAX_FILES) {
			throw new RequestException('files must list between 1 and ' . self::MAX_FILES . ' files.');
		}

		$files = [];
		$total = 0;
		foreach ($list as $file) {
			$path = is_array($file) ? ($file['path'] ?? null) : null;
			$contents = is_array($file) ? ($file['contents'] ?? null) : null;
			if (!is_string($path) || !is_string($contents)) {
				throw new RequestException('Every file needs a path and string contents.');
			}
			$path = $this->checkPath($path);
			if (isset($files[$path])) {
				throw new RequestException("The file $path is listed twice.");
			}
			$total += strlen($contents);
			if ($total > self::MAX_TOTAL_BYTES) {
				throw new RequestException('The app is larger than ' . (self::MAX_TOTAL_BYTES / 1024 / 1024) . ' MB.', 413);
			}
			$files[$path] = $contents;
		}
		if (!isset($files['appinfo/info.xml'])) {
			throw new RequestException('The app has no appinfo/info.xml.');
		}
		return [$appId, $files];
	}

	/** @throws RequestException */
	private function checkPath(string $path): string {
		if (strlen($path) > 255 || str_contains($path, "\0") || str_contains($path, '\\')) {
			throw new RequestException('Invalid file path.');
		}
		$segments = explode('/', $path);
		foreach ($segments as $segment) {
			if ($segment === '' || $segment === '.' || $segment === '..' || !preg_match(self::SEGMENT_PATTERN, $segment)) {
				throw new RequestException('Invalid file path: ' . substr($path, 0, 100));
			}
		}
		return $path;
	}

	/** @throws RequestException */
	private function checkInfoXml(string $appId, string $xml): void {
		$previous = libxml_use_internal_errors(true);
		try {
			// LIBXML_NONET: never fetch external entities or schemas.
			$info = simplexml_load_string($xml, \SimpleXMLElement::class, LIBXML_NONET);
		} finally {
			libxml_clear_errors();
			libxml_use_internal_errors($previous);
		}
		if ($info === false || $info->getName() !== 'info') {
			throw new RequestException('appinfo/info.xml is not valid XML.');
		}
		if ((string)$info->id !== $appId) {
			throw new RequestException('The id in appinfo/info.xml does not match appId.');
		}
	}

	private function existsAnywhere(string $appId): bool {
		if ($this->installer->isDownloaded($appId)) {
			return true;
		}
		return $this->appManager->isInstalled($appId);
	}

	/**
	 * Writes the files into a temporary folder.
	 *
	 * @param array<string, string> $files
	 * @throws RequestException
	 */
	private function stage(array $files): string {
		$staging = $this->tempManager->getTemporaryFolder('naechste');
		if ($staging === false) {
			throw new RequestException('Could not create a temporary folder.', 500);
		}
		$staging = rtrim($staging, '/');
		foreach ($files as $path => $contents) {
			$file = $staging . '/' . $path;
			$dir = dirname($file);
			if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
				throw new RequestException('Could not write the app files.', 500);
			}
			if (file_put_contents($file, $contents) === false) {
				throw new RequestException('Could not write the app files.', 500);
			}
		}
		return $staging;
	}

	private function copyDirectory(string $from, string $to): void {
		if (!is_dir($to) && !mkdir($to, 0755, true) && !is_dir($to)) {
			throw new RequestException('Could not write into the apps folder.', 500);
		}
		$items = new \RecursiveIteratorIterator(
			new \RecursiveDirectoryIterator($from, \FilesystemIterator::SKIP_DOTS),
			\RecursiveIteratorIterator::SELF_FIRST,
		);
		/** @var \SplFileInfo $item */
		foreach ($items as $item) {
			$relative = substr($item->getPathname(), strlen($from) + 1);
			$destination = $to . '/' . $relative;
			if ($item->isDir()) {
				if (!is_dir($destination) && !mkdir($destination, 0755, true) && !is_dir($destination)) {
					throw new RequestException('Could not write into the apps folder.', 500);
				}
			} elseif (!copy($item->getPathname(), $destination)) {
				throw new RequestException('Could not write into the apps folder.', 500);
			}
		}
	}

	private function removeDirectory(string $dir): void {
		if (!is_dir($dir) || is_link($dir)) {
			return;
		}
		$items = new \RecursiveIteratorIterator(
			new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
			\RecursiveIteratorIterator::CHILD_FIRST,
		);
		/** @var \SplFileInfo $item */
		foreach ($items as $item) {
			if ($item->isDir() && !$item->isLink()) {
				rmdir($item->getPathname());
			} else {
				unlink($item->getPathname());
			}
		}
		rmdir($dir);
	}

	/** Drops cached bytecode of replaced PHP files so an update takes effect at once. */
	private function invalidateOpcache(string $dir): void {
		if (!function_exists('opcache_invalidate')) {
			return;
		}
		$items = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS));
		/** @var \SplFileInfo $item */
		foreach ($items as $item) {
			if ($item->getExtension() === 'php') {
				opcache_invalidate($item->getPathname(), true);
			}
		}
	}

	private function appUrl(string $appId): string {
		$fallback = $this->urlGenerator->getAbsoluteURL('/index.php/apps/' . $appId . '/');
		try {
			// Right after a first install the app's routes aren't loaded in this
			// request, and the router answers with the base URL instead.
			$url = $this->urlGenerator->linkToRouteAbsolute($appId . '.page.index');
			return str_contains($url, '/apps/' . $appId) ? $url : $fallback;
		} catch (\Throwable) {
			return $fallback;
		}
	}
}
