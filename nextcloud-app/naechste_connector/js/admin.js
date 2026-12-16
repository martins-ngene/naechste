/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Copy buttons and key rotation for the connector's admin settings.
 * Plain JavaScript so the connector needs no build step.
 */
(function () {
	'use strict'

	function init() {
		const root = document.getElementById('naechste-connector')
		if (!root) return
		const keyInput = document.getElementById('naechste-key')
		const message = document.getElementById('naechste-message')
		const say = (text) => { message.textContent = text }

		root.querySelectorAll('.naechste-copy').forEach((button) => {
			button.addEventListener('click', async () => {
				const input = document.getElementById(button.dataset.target)
				try {
					await navigator.clipboard.writeText(input.value)
					say(t('naechste_connector', 'Copied.'))
				} catch (e) {
					input.type = 'text'
					input.select()
					say(t('naechste_connector', 'Press Ctrl+C to copy.'))
				}
			})
		})

		document.getElementById('naechste-show').addEventListener('click', () => {
			keyInput.type = keyInput.type === 'password' ? 'text' : 'password'
		})

		document.getElementById('naechste-regenerate').addEventListener('click', async () => {
			if (!window.confirm(t('naechste_connector', 'Generate a new key? Nächste stops working with this Nextcloud until you paste the new key.'))) {
				return
			}
			const response = await fetch(root.dataset.regenerateUrl, {
				method: 'POST',
				headers: { requesttoken: window.OC.requestToken, 'Content-Type': 'application/json' },
			})
			if (!response.ok) {
				say(t('naechste_connector', 'Could not generate a new key. Reload the page and try again.'))
				return
			}
			const data = await response.json()
			keyInput.value = data.key
			keyInput.type = 'text'
			say(t('naechste_connector', 'New key generated. Paste it into Nächste.'))
		})
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init)
	} else {
		init()
	}
})()
