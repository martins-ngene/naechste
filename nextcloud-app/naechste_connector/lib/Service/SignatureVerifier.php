<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Service;

use OCA\NaechsteConnector\AppInfo\Application;
use OCA\NaechsteConnector\Exception\RequestException;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\ICache;
use OCP\ICacheFactory;

/**
 * Checks request signatures.
 *
 * The web app signs "<timestamp>\n<nonce>\n<raw body>" with HMAC-SHA256 and
 * the connector key, and sends:
 *
 *   X-Naechste-Timestamp: unix seconds
 *   X-Naechste-Nonce:     16-64 random characters, used once
 *   X-Naechste-Signature: lowercase hex HMAC
 *
 * Requests older or newer than five minutes are refused, and each nonce is
 * remembered for ten minutes (when a cache is configured) so a captured
 * request cannot be replayed.
 */
class SignatureVerifier {
	public const MAX_SKEW_SECONDS = 300;
	private const NONCE_TTL = 600;

	private ICache $nonces;

	public function __construct(
		private KeyService $keys,
		private ITimeFactory $time,
		ICacheFactory $cacheFactory,
	) {
		$this->nonces = $cacheFactory->isAvailable()
			? $cacheFactory->createDistributed(Application::APP_ID . '-nonces')
			: $cacheFactory->createLocal(Application::APP_ID . '-nonces');
	}

	public static function sign(string $key, string $timestamp, string $nonce, string $body): string {
		return hash_hmac('sha256', $timestamp . "\n" . $nonce . "\n" . $body, $key);
	}

	/**
	 * @throws RequestException 401 when the signature is missing, stale, reused or wrong
	 */
	public function verify(string $timestamp, string $nonce, string $signature, string $body): void {
		$key = $this->keys->findKey();
		if ($key === null) {
			throw new RequestException('The connector has no key yet. Open its admin settings first.', 401);
		}
		if (!preg_match('/^\d{9,12}$/', $timestamp)
			|| !preg_match('/^[A-Za-z0-9_-]{16,64}$/', $nonce)
			|| !preg_match('/^[0-9a-f]{64}$/', $signature)) {
			throw new RequestException('The request is not signed.', 401);
		}
		if (abs($this->time->getTime() - (int)$timestamp) > self::MAX_SKEW_SECONDS) {
			throw new RequestException('The request signature has expired. Check the clocks of both machines.', 401);
		}
		if (!hash_equals(self::sign($key, $timestamp, $nonce, $body), $signature)) {
			throw new RequestException('The signature does not match. Check the connector key.', 401);
		}
		if ($this->nonces->get($nonce) !== null) {
			throw new RequestException('This request was already used.', 401);
		}
		$this->nonces->set($nonce, 1, self::NONCE_TTL);
	}
}
