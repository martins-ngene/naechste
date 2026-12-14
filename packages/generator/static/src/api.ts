/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import axios from '@nextcloud/axios'
import { generateOcsUrl } from '@nextcloud/router'
import { APP_ID } from './spec'
import type { EntityMeta, FieldValue, Item } from './types'

// The OCS-APIRequest header is required by Nextcloud's OCS API and, with the
// request token @nextcloud/axios adds, protects these calls against CSRF.
const headers = { 'OCS-APIRequest': 'true', Accept: 'application/json' }

const url = (entity: EntityMeta, id?: number) =>
	generateOcsUrl(`/apps/${APP_ID}/api/v1/${entity.path}${id === undefined ? '' : `/${id}`}`)

export class ApiError extends Error {
	constructor(message: string, public errors: Record<string, string> = {}) {
		super(message)
		this.name = 'ApiError'
	}
}

async function call<T>(request: Promise<{ data: { ocs: { data: T } } }>): Promise<T> {
	try {
		const response = await request
		return response.data.ocs.data
	} catch (error) {
		const data = (error as { response?: { data?: { ocs?: { data?: { message?: string, errors?: Record<string, string> } } } } })
			.response?.data?.ocs?.data
		throw new ApiError(data?.message ?? (error as Error).message, data?.errors ?? {})
	}
}

export const listItems = (entity: EntityMeta) =>
	call<Item[]>(axios.get(url(entity), { headers }))

export const getItem = (entity: EntityMeta, id: number) =>
	call<Item>(axios.get(url(entity, id), { headers }))

export const createItem = (entity: EntityMeta, data: Record<string, FieldValue>) =>
	call<Item>(axios.post(url(entity), { data }, { headers }))

export const updateItem = (entity: EntityMeta, id: number, data: Record<string, FieldValue>) =>
	call<Item>(axios.put(url(entity, id), { data }, { headers }))

export const deleteItem = (entity: EntityMeta, id: number) =>
	call<Item>(axios.delete(url(entity, id), { headers }))
