<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Controller;

use OCA\NaechsteConnector\AppInfo\Application;
use OCA\NaechsteConnector\Exception\RequestException;
use OCA\NaechsteConnector\Service\AppInstaller;
use OCA\NaechsteConnector\Service\SignatureVerifier;
use OCP\App\IAppManager;
use OCP\AppFramework\ApiController;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\BruteForceProtection;
use OCP\AppFramework\Http\Attribute\CORS;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\ServerVersion;

/**
 * Install API, called from the browser by the Nächste web app.
 *
 * Public, cross-origin and without CSRF token because no session is ever
 * used: every request must carry a valid HMAC signature made with the
 * connector key (see SignatureVerifier). Failed signatures are throttled.
 */
#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class InstallController extends ApiController {
	private const ACTION = 'naechste_connector_signature';

	public function __construct(
		IRequest $request,
		private SignatureVerifier $verifier,
		private AppInstaller $installer,
		private IAppManager $appManager,
		private ServerVersion $serverVersion,
	) {
		parent::__construct(
			Application::APP_ID,
			$request,
			'GET, POST',
			'Content-Type, X-Naechste-Timestamp, X-Naechste-Nonce, X-Naechste-Signature',
			3600,
		);
	}

	/**
	 * CORS preflight. Also allows requests from a public site to a Nextcloud
	 * on a private network (Chrome's Private Network Access), so the hosted
	 * web app can install into a Nextcloud at http://localhost.
	 */
	#[NoCSRFRequired]
	#[PublicPage]
	#[\Override]
	public function preflightedCors() {
		$response = parent::preflightedCors();
		$response->addHeader('Access-Control-Allow-Private-Network', 'true');
		return $response;
	}

	/** Lets the web app test the URL and key before sending an app. */
	#[PublicPage]
	#[NoCSRFRequired]
	#[CORS]
	#[BruteForceProtection(action: self::ACTION)]
	public function status(): JSONResponse {
		try {
			$this->verify('');
		} catch (RequestException $e) {
			return $this->error($e, throttle: true);
		}
		return new JSONResponse([
			'connector' => $this->appManager->getAppVersion(Application::APP_ID),
			'nextcloud' => $this->serverVersion->getVersionString(),
			'apps' => $this->installer->managedApps(),
		]);
	}

	/** Installs or updates one generated app. */
	#[PublicPage]
	#[NoCSRFRequired]
	#[CORS]
	#[BruteForceProtection(action: self::ACTION)]
	public function install(): JSONResponse {
		$body = $this->rawBody();
		try {
			$this->verify($body);
		} catch (RequestException $e) {
			return $this->error($e, throttle: true);
		}

		try {
			$payload = json_decode($body, true, 16, JSON_THROW_ON_ERROR);
			if (!is_array($payload)) {
				throw new RequestException('The body must be a JSON object.');
			}
			$result = $this->installer->install($payload);
		} catch (\JsonException) {
			return $this->error(new RequestException('The body must be JSON.'));
		} catch (RequestException $e) {
			return $this->error($e);
		}
		return new JSONResponse($result, $result['action'] === 'installed' ? Http::STATUS_CREATED : Http::STATUS_OK);
	}

	/** @throws RequestException */
	private function verify(string $body): void {
		$this->verifier->verify(
			$this->request->getHeader('X-Naechste-Timestamp'),
			$this->request->getHeader('X-Naechste-Nonce'),
			strtolower($this->request->getHeader('X-Naechste-Signature')),
			$body,
		);
	}

	private function rawBody(): string {
		$length = (int)($this->request->getHeader('Content-Length') ?: 0);
		if ($length > AppInstaller::MAX_TOTAL_BYTES * 2) {
			return '';
		}
		$body = file_get_contents('php://input', length: AppInstaller::MAX_TOTAL_BYTES * 2);
		return $body === false ? '' : $body;
	}

	private function error(RequestException $e, bool $throttle = false): JSONResponse {
		$response = new JSONResponse(['message' => $e->getMessage()], $e->getStatus());
		if ($throttle) {
			$response->throttle(['action' => self::ACTION]);
		}
		return $response;
	}
}
