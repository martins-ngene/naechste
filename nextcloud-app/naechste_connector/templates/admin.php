<?php

declare(strict_types=1);

/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * @var array{url: string, key: string, apps: list<string>, regenerateUrl: string} $_
 * @var \OCP\IL10N $l
 */
?>
<div id="naechste-connector" class="section" data-regenerate-url="<?php p($_['regenerateUrl']); ?>">
	<h2><?php p($l->t('Nächste Connector')); ?></h2>
	<p class="settings-hint">
		<?php p($l->t('Paste these two values into Nächste under "Install to my Nextcloud". Anyone with the key can install apps on this Nextcloud, so share it only with admins.')); ?>
	</p>

	<p>
		<label for="naechste-url"><?php p($l->t('Nextcloud URL')); ?></label><br>
		<input id="naechste-url" type="text" readonly value="<?php p($_['url']); ?>" style="width: 100%; max-width: 480px">
		<button type="button" class="naechste-copy" data-target="naechste-url"><?php p($l->t('Copy')); ?></button>
	</p>

	<p>
		<label for="naechste-key"><?php p($l->t('Connector key')); ?></label><br>
		<input id="naechste-key" type="password" readonly value="<?php p($_['key']); ?>" style="width: 100%; max-width: 480px" autocomplete="off">
		<button type="button" id="naechste-show"><?php p($l->t('Show')); ?></button>
		<button type="button" class="naechste-copy" data-target="naechste-key"><?php p($l->t('Copy')); ?></button>
		<button type="button" id="naechste-regenerate"><?php p($l->t('Generate a new key')); ?></button>
	</p>
	<p id="naechste-message" class="settings-hint" role="status"></p>

	<h3><?php p($l->t('Apps installed by Nächste')); ?></h3>
	<?php if ($_['apps'] === []) { ?>
		<p class="settings-hint"><?php p($l->t('None yet.')); ?></p>
	<?php } else { ?>
		<ul>
			<?php foreach ($_['apps'] as $app) { ?>
				<li><code><?php p($app); ?></code></li>
			<?php } ?>
		</ul>
	<?php } ?>
</div>
