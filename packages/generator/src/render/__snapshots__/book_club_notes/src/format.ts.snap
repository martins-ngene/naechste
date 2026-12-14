/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { t } from '@nextcloud/l10n'
import { APP_ID } from './spec'
import type { FieldMeta, FieldValue, Item } from './types'

/** Parses a stored YYYY-MM-DD value as a local calendar date. */
export function parseDate(value: string): Date {
	const [y, m, d] = value.split('-').map(Number)
	return new Date(y, m - 1, d)
}

/** Formats a Date as YYYY-MM-DD in local time. */
export function toDateString(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0')
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatValue(value: FieldValue | undefined, field: FieldMeta): string {
	if (value === null || value === undefined || value === '') {
		return '—'
	}
	switch (field.type) {
	case 'boolean':
		return value ? t(APP_ID, 'Yes') : t(APP_ID, 'No')
	case 'date':
		return parseDate(String(value)).toLocaleDateString()
	case 'datetime':
		return new Date(String(value)).toLocaleString()
	case 'number':
		return Number(value).toLocaleString()
	default:
		return String(value)
	}
}

export function itemTitle(item: Item, titleField: FieldMeta | undefined, fallback: string): string {
	if (titleField) {
		const value = item[titleField.name]
		if (value !== null && value !== undefined && value !== '') {
			return formatValue(value, titleField)
		}
	}
	return `${fallback} #${item.id}`
}
