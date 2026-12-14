<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * The install API is called from the browser by the Nächste web app, so it
 * is a plain (non-OCS) route with CORS and an OPTIONS preflight. Requests are
 * authenticated by an HMAC signature, never by a session.
 */
return [
	'routes' => [
		['name' => 'install#status', 'url' => '/api/v1/status', 'verb' => 'GET'],
		['name' => 'install#install', 'url' => '/api/v1/install', 'verb' => 'POST'],
		['name' => 'install#preflighted_cors', 'url' => '/api/v1/{path}', 'verb' => 'OPTIONS', 'requirements' => ['path' => '.+']],
		['name' => 'settings#regenerate_key', 'url' => '/settings/key', 'verb' => 'POST'],
	],
];
