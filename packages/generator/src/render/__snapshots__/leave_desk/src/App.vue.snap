<!--
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import NcAppContent from '@nextcloud/vue/components/NcAppContent'
import NcAppNavigation from '@nextcloud/vue/components/NcAppNavigation'
import NcAppNavigationItem from '@nextcloud/vue/components/NcAppNavigationItem'
import NcContent from '@nextcloud/vue/components/NcContent'
import EntityDetail from './components/EntityDetail.vue'
import EntityForm from './components/EntityForm.vue'
import EntityList from './components/EntityList.vue'
import { APP_ID, ENTITIES, NAVIGATION } from './spec'
import type { EntityMeta, Item, ViewType } from './types'

type Screen =
	| { view: 'list' }
	| { view: 'detail', id: number }
	| { view: 'form', item?: Item }

const entityName = ref(NAVIGATION[0]?.entity ?? ENTITIES[0].name)
const entity = computed<EntityMeta>(() => ENTITIES.find((e) => e.name === entityName.value) ?? ENTITIES[0])
const has = (view: ViewType) => entity.value.views.includes(view)
const home = (): Screen => (has('list') ? { view: 'list' } : { view: 'form' })
const screen = ref<Screen>(home())
// Bumped to remount the list after a save or delete.
const version = ref(0)

function selectEntity(name: string) {
	entityName.value = name
	screen.value = home()
}

function open(id: number) {
	screen.value = has('detail') ? { view: 'detail', id } : { view: 'form' }
}

function saved(item: Item) {
	version.value++
	screen.value = has('detail') ? { view: 'detail', id: item.id } : home()
}

function removed() {
	version.value++
	screen.value = home()
}
</script>

<template>
	<NcContent :app-name="APP_ID">
		<NcAppNavigation v-if="NAVIGATION.length > 1">
			<template #list>
				<NcAppNavigationItem
					v-for="item in NAVIGATION"
					:key="item.entity"
					:name="item.label"
					:active="item.entity === entityName"
					@click="selectEntity(item.entity)" />
			</template>
		</NcAppNavigation>
		<NcAppContent>
			<div :class="$style.page">
				<EntityList
					v-if="screen.view === 'list'"
					:key="`${entity.name}-${version}`"
					:entity="entity"
					:can-create="has('form')"
					:can-open="has('detail') || has('form')"
					@create="screen = { view: 'form' }"
					@open="open" />
				<EntityDetail
					v-else-if="screen.view === 'detail'"
					:key="`${entity.name}-${screen.id}-${version}`"
					:entity="entity"
					:id="screen.id"
					:can-edit="has('form')"
					@back="screen = home()"
					@edit="(item) => (screen = { view: 'form', item })"
					@deleted="removed" />
				<EntityForm
					v-else
					:key="`${entity.name}-${screen.item?.id ?? 'new'}`"
					:entity="entity"
					:item="screen.item"
					:can-cancel="has('list') || !!screen.item"
					@cancel="screen = screen.item && has('detail') ? { view: 'detail', id: screen.item.id } : home()"
					@saved="saved" />
			</div>
		</NcAppContent>
	</NcContent>
</template>

<style module>
.page {
	max-width: 900px;
	margin: 0 auto;
	padding: calc(var(--default-grid-baseline, 4px) * 4);
	padding-top: calc(var(--default-clickable-area, 34px) + 16px);
}
</style>
