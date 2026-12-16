<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Tests\Unit\Service;

use OC\Installer;
use OCA\NaechsteConnector\Exception\RequestException;
use OCA\NaechsteConnector\Service\AppInstaller;
use OCP\App\IAppManager;
use OCP\IAppConfig;
use OCP\ITempManager;
use OCP\IURLGenerator;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class AppInstallerTest extends TestCase {
	private string $root;
	private string $appsDir;
	/** @var list<string> */
	private array $managed = [];
	/** @var list<string> */
	private array $installedApps = [];
	private IAppManager&MockObject $appManager;
	private Installer&MockObject $installer;

	protected function setUp(): void {
		$this->root = sys_get_temp_dir() . '/naechste-test-' . bin2hex(random_bytes(6));
		$this->appsDir = $this->root . '/custom_apps';
		mkdir($this->appsDir, 0777, true);
		$this->managed = [];
		$this->installedApps = [];

		$this->appManager = $this->createMock(IAppManager::class);
		$this->appManager->method('isShipped')->willReturnCallback(fn ($id) => in_array($id, ['files', 'calendar'], true));
		$this->appManager->method('isInstalled')->willReturnCallback(fn ($id) => in_array($id, $this->installedApps, true));
		$this->appManager->method('getAppVersion')->willReturn('1.0.0');

		$this->installer = $this->createMock(Installer::class);
		$this->installer->method('getInstallPath')->willReturn($this->appsDir);
		$this->installer->method('isDownloaded')->willReturnCallback(fn ($id) => is_dir($this->appsDir . '/' . $id));
		$this->installer->method('installApp')->willReturnCallback(function (string $id) {
			$this->installedApps[] = $id;
			return $id;
		});
	}

	protected function tearDown(): void {
		exec('rm -rf ' . escapeshellarg($this->root));
	}

	private function installer(): AppInstaller {
		$config = $this->createMock(IAppConfig::class);
		$config->method('getValueArray')->willReturnCallback(fn () => $this->managed);
		$config->method('setValueArray')->willReturnCallback(function (string $app, string $key, array $value) {
			$this->managed = $value;
			return true;
		});

		$temp = $this->createMock(ITempManager::class);
		$temp->method('getTemporaryFolder')->willReturnCallback(function () {
			$dir = $this->root . '/tmp-' . bin2hex(random_bytes(4));
			mkdir($dir, 0777, true);
			return $dir;
		});

		$urls = $this->createMock(IURLGenerator::class);
		$urls->method('getAbsoluteURL')->willReturnCallback(fn (string $path) => 'https://cloud.example' . $path);
		$urls->method('linkToRouteAbsolute')->willThrowException(new \RuntimeException('no route yet'));

		return new AppInstaller($this->appManager, $this->installer, $config, $temp, $urls, $this->createMock(LoggerInterface::class));
	}

	/** @return array{appId: string, files: list<array{path: string, contents: string}>} */
	private function payload(string $appId = 'leave_desk', array $extra = []): array {
		return [
			'appId' => $appId,
			'files' => [
				['path' => 'appinfo/info.xml', 'contents' => "<?xml version=\"1.0\"?>\n<info><id>$appId</id><version>1.0.0</version></info>"],
				['path' => 'lib/AppInfo/Application.php', 'contents' => "<?php\n"],
				...$extra,
			],
		];
	}

	public function testInstallsANewAppAndRemembersIt(): void {
		$result = $this->installer()->install($this->payload());

		$this->assertSame('installed', $result['action']);
		$this->assertSame('https://cloud.example/index.php/apps/leave_desk/', $result['url']);
		$this->assertFileExists($this->appsDir . '/leave_desk/appinfo/info.xml');
		$this->assertFileExists($this->appsDir . '/leave_desk/lib/AppInfo/Application.php');
		$this->assertSame(['leave_desk'], $this->managed);
		$this->assertSame(['leave_desk'], $this->installedApps);
	}

	public function testUpdatesAnAppItInstalledAndDropsOldFiles(): void {
		$installer = $this->installer();
		$installer->install($this->payload(extra: [['path' => 'old.txt', 'contents' => 'old']]));

		$this->appManager->expects($this->once())->method('upgradeApp')->with('leave_desk');
		$result = $installer->install($this->payload());

		$this->assertSame('updated', $result['action']);
		$this->assertFileDoesNotExist($this->appsDir . '/leave_desk/old.txt');
	}

	public function testRefusesToReplaceAnAppItDidNotInstall(): void {
		mkdir($this->appsDir . '/leave_desk');
		file_put_contents($this->appsDir . '/leave_desk/keep.txt', 'mine');

		$this->assertRefused('not installed by Nächste', 409, fn () => $this->installer()->install($this->payload()));
		$this->assertFileExists($this->appsDir . '/leave_desk/keep.txt');
	}

	public function testRefusesShippedApps(): void {
		$this->assertRefused('belongs to Nextcloud', 409, fn () => $this->installer()->install($this->payload('calendar')));
	}

	public function testRefusesToReplaceItself(): void {
		$this->assertRefused('belongs to Nextcloud', 409, fn () => $this->installer()->install($this->payload('naechste_connector')));
	}

	/** @return array<string, array{string}> */
	public static function badPaths(): array {
		return [
			'parent folder' => ['../evil.php'],
			'parent inside' => ['lib/../../evil.php'],
			'absolute' => ['/etc/passwd'],
			'current folder' => ['./lib/x.php'],
			'empty segment' => ['lib//x.php'],
			'backslash' => ['lib\\x.php'],
			'null byte' => ["lib/x.php\0.txt"],
			'trailing slash' => ['lib/'],
		];
	}

	#[DataProvider('badPaths')]
	public function testRefusesUnsafePaths(string $path): void {
		$this->assertRefused('Invalid file path', 400, fn () => $this->installer()->install($this->payload(extra: [['path' => $path, 'contents' => 'x']])));
		$this->assertSame([], $this->installedApps);
		$this->assertDirectoryDoesNotExist($this->appsDir . '/leave_desk');
	}

	/** @return array<string, array{array<array-key, mixed>, string}> */
	public static function badPayloads(): array {
		$info = ['path' => 'appinfo/info.xml', 'contents' => '<info><id>leave_desk</id></info>'];
		return [
			'missing app id' => [['files' => [$info]], 'appId must be'],
			'uppercase app id' => [['appId' => 'LeaveDesk', 'files' => [$info]], 'appId must be'],
			'no files' => [['appId' => 'leave_desk', 'files' => []], 'files must list'],
			'file without contents' => [['appId' => 'leave_desk', 'files' => [['path' => 'a.txt']]], 'path and string contents'],
			'duplicate file' => [['appId' => 'leave_desk', 'files' => [$info, $info]], 'listed twice'],
			'no info.xml' => [['appId' => 'leave_desk', 'files' => [['path' => 'a.txt', 'contents' => '']]], 'no appinfo/info.xml'],
			'info.xml not xml' => [['appId' => 'leave_desk', 'files' => [['path' => 'appinfo/info.xml', 'contents' => 'nope']]], 'not valid XML'],
			'info.xml other id' => [['appId' => 'leave_desk', 'files' => [['path' => 'appinfo/info.xml', 'contents' => '<info><id>other_app</id></info>']]], 'does not match'],
		];
	}

	#[DataProvider('badPayloads')]
	public function testRefusesBadPayloads(array $payload, string $message): void {
		$this->assertRefused($message, 400, fn () => $this->installer()->install($payload));
	}

	public function testRefusesAppsOverTheSizeLimit(): void {
		$big = str_repeat('x', AppInstaller::MAX_TOTAL_BYTES);
		$this->assertRefused('larger than', 413, fn () => $this->installer()->install($this->payload(extra: [['path' => 'big.txt', 'contents' => $big]])));
	}

	public function testReportsAFailedInstall(): void {
		$installer = $this->installer();
		$this->appManager->method('enableApp')->willThrowException(new \RuntimeException('migration failed'));
		$this->assertRefused('migration failed', 500, fn () => $installer->install($this->payload()));
		// Ownership is kept, so a fixed app can be sent again.
		$this->assertSame(['leave_desk'], $this->managed);
	}

	/** Runs $install and checks it is refused with this message and HTTP status. */
	private function assertRefused(string $message, int $status, callable $install): void {
		try {
			$install();
		} catch (RequestException $e) {
			$this->assertStringContainsString($message, $e->getMessage());
			$this->assertSame($status, $e->getStatus());
			return;
		}
		$this->fail("Expected the install to be refused with \"$message\"");
	}
}
