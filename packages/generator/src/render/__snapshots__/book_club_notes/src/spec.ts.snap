/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The app's data model, read at runtime: the page template names the app
 * (data-app-id) and the PageController passes the spec as initial state.
 * Keeping it out of the bundle lets every generated app ship the same
 * prebuilt frontend.
 */
import { loadState } from '@nextcloud/initial-state'
import type { EntityMeta, NavigationMeta } from './types'

interface UiSpec {
	appName: string
	entities: EntityMeta[]
	navigation: NavigationMeta[]
}

export const ROOT = document.getElementById('naechste-app') as HTMLElement

export const APP_ID = ROOT.dataset.appId as string

const spec = loadState<UiSpec>(APP_ID, 'spec')

export const APP_NAME = spec.appName

export const ENTITIES: EntityMeta[] = spec.entities

export const NAVIGATION: NavigationMeta[] = spec.navigation
