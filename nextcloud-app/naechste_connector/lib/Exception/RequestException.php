<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\NaechsteConnector\Exception;

/** A request the connector refuses, with the HTTP status to answer with. */
class RequestException extends \Exception {
	public function __construct(
		string $message,
		private int $status = 400,
	) {
		parent::__construct($message);
	}

	public function getStatus(): int {
		return $this->status;
	}
}
