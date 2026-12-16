<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Tests\Unit\Service;

use OCA\NaechsteConnector\Exception\RequestException;
use OCA\NaechsteConnector\Service\KeyService;
use OCA\NaechsteConnector\Service\SignatureVerifier;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\ICache;
use OCP\ICacheFactory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class SignatureVerifierTest extends TestCase {
	private const KEY = 'nxk_testkeytestkeytestkeytestkeytestkeytestkeytest';
	private const NOW = 1_800_000_000;
	private const NONCE = 'abcdefghijklmnop1234';

	private ?string $key = self::KEY;
	/** @var array<string, mixed> */
	private array $cached = [];

	private function verifier(): SignatureVerifier {
		$keys = $this->createMock(KeyService::class);
		$keys->method('findKey')->willReturnCallback(fn () => $this->key);

		$time = $this->createMock(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);

		$cache = $this->createMock(ICache::class);
		$cache->method('get')->willReturnCallback(fn (string $k) => $this->cached[$k] ?? null);
		$cache->method('set')->willReturnCallback(function (string $k, $v) {
			$this->cached[$k] = $v;
			return true;
		});
		$factory = $this->createMock(ICacheFactory::class);
		$factory->method('isAvailable')->willReturn(true);
		$factory->method('createDistributed')->willReturn($cache);

		return new SignatureVerifier($keys, $time, $factory);
	}

	private function sign(string $timestamp, string $nonce, string $body, string $key = self::KEY): string {
		return SignatureVerifier::sign($key, $timestamp, $nonce, $body);
	}

	public function testAcceptsAValidSignature(): void {
		$ts = (string)self::NOW;
		$this->verifier()->verify($ts, self::NONCE, $this->sign($ts, self::NONCE, '{"a":1}'), '{"a":1}');
		$this->addToAssertionCount(1);
	}

	public function testMatchesTheWebAppsSigningFormat(): void {
		// Same input and output as apps/web/src/lib/connector.ts signRequest().
		$expected = hash_hmac('sha256', "1800000000\n" . self::NONCE . "\n{}", self::KEY);
		$this->assertSame($expected, SignatureVerifier::sign(self::KEY, '1800000000', self::NONCE, '{}'));
	}

	public function testRefusesAReplayedNonce(): void {
		$verifier = $this->verifier();
		$ts = (string)self::NOW;
		$signature = $this->sign($ts, self::NONCE, '');
		$verifier->verify($ts, self::NONCE, $signature, '');
		$this->expectRefusal('already used');
		$verifier->verify($ts, self::NONCE, $signature, '');
	}

	public function testRefusesATamperedBody(): void {
		$ts = (string)self::NOW;
		$this->expectRefusal('does not match');
		$this->verifier()->verify($ts, self::NONCE, $this->sign($ts, self::NONCE, '{"a":1}'), '{"a":2}');
	}

	public function testRefusesTheWrongKey(): void {
		$ts = (string)self::NOW;
		$this->expectRefusal('does not match');
		$this->verifier()->verify($ts, self::NONCE, $this->sign($ts, self::NONCE, '', 'nxk_other'), '');
	}

	public function testRefusesAStaleTimestamp(): void {
		$ts = (string)(self::NOW - SignatureVerifier::MAX_SKEW_SECONDS - 1);
		$this->expectRefusal('expired');
		$this->verifier()->verify($ts, self::NONCE, $this->sign($ts, self::NONCE, ''), '');
	}

	public function testRefusesEverythingBeforeAKeyExists(): void {
		$this->key = null;
		$ts = (string)self::NOW;
		$this->expectRefusal('no key');
		$this->verifier()->verify($ts, self::NONCE, $this->sign($ts, self::NONCE, ''), '');
	}

	/** @return array<string, array{string, string, string}> */
	public static function malformedHeaders(): array {
		$good = str_repeat('a', 64);
		return [
			'missing timestamp' => ['', self::NONCE, $good],
			'timestamp with letters' => ['18000000x0', self::NONCE, $good],
			'short nonce' => [(string)self::NOW, 'short', $good],
			'nonce with spaces' => [(string)self::NOW, 'abcdefgh ijklmnop', $good],
			'short signature' => [(string)self::NOW, self::NONCE, 'abc'],
			'uppercase signature' => [(string)self::NOW, self::NONCE, strtoupper($good)],
		];
	}

	#[DataProvider('malformedHeaders')]
	public function testRefusesMalformedHeaders(string $timestamp, string $nonce, string $signature): void {
		$this->expectRefusal('not signed');
		$this->verifier()->verify($timestamp, $nonce, $signature, '');
	}

	private function expectRefusal(string $message): void {
		$this->expectException(RequestException::class);
		$this->expectExceptionMessage($message);
	}
}
