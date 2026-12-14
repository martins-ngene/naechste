/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export type FieldType = 'string' | 'text' | 'number' | 'boolean' | 'date' | 'datetime' | 'enum'

export type ViewType = 'list' | 'form' | 'detail'

export interface FieldMeta {
	name: string
	label: string
	type: FieldType
	required: boolean
	options?: string[]
	description?: string
}

export interface EntityMeta {
	name: string
	label: string
	labelPlural: string
	/** URL segment of the entity's OCS API. */
	path: string
	titleField: string
	listFields: string[]
	views: ViewType[]
	fields: FieldMeta[]
}

export interface NavigationMeta {
	entity: string
	label: string
}

export type FieldValue = string | number | boolean | null

export interface Item {
	id: number
	createdAt: number
	updatedAt: number
	[field: string]: FieldValue
}
