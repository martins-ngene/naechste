<!--
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { deleteItem, getItem } from '../api'
import { formatValue, itemTitle } from '../format'
import { APP_ID } from '../spec'
import type { EntityMeta, Item } from '../types'

const props = defineProps<{
	entity: EntityMeta
	id: number
	canEdit: boolean
}>()

const emit = defineEmits<{
	back: []
	edit: [item: Item]
	deleted: []
}>()

const item = ref<Item | null>(null)
const loading = ref(true)
const busy = ref(false)
const error = ref('')

const title = computed(() => item.value
	? itemTitle(item.value, props.entity.fields.find((f) => f.name === props.entity.titleField), props.entity.label)
	: '')

onMounted(async () => {
	try {
		item.value = await getItem(props.entity, props.id)
	} catch (e) {
		error.value = (e as Error).message
	} finally {
		loading.value = false
	}
})

async function remove() {
	if (!window.confirm(t(APP_ID, 'Delete this {label}?', { label: props.entity.label.toLowerCase() }))) {
		return
	}
	busy.value = true
	try {
		await deleteItem(props.entity, props.id)
		emit('deleted')
	} catch (e) {
		error.value = (e as Error).message
	} finally {
		busy.value = false
	}
}
</script>

<template>
	<section>
		<NcButton variant="tertiary" @click="emit('back')">
			← {{ entity.labelPlural }}
		</NcButton>

		<NcLoadingIcon v-if="loading" :size="32" />
		<NcNoteCard v-if="error" type="error">
			{{ error }}
		</NcNoteCard>

		<template v-if="item">
			<header :class="$style.header">
				<h2>{{ title }}</h2>
				<div :class="$style.actions">
					<NcButton v-if="canEdit" @click="emit('edit', item)">
						{{ t(APP_ID, 'Edit') }}
					</NcButton>
					<NcButton variant="error" :disabled="busy" @click="remove">
						{{ t(APP_ID, 'Delete') }}
					</NcButton>
				</div>
			</header>

			<dl :class="$style.fields">
				<template v-for="field in entity.fields" :key="field.name">
					<dt>{{ field.label }}</dt>
					<dd :class="{ [$style.long]: field.type === 'text' }">
						{{ formatValue(item[field.name], field) }}
					</dd>
				</template>
				<dt>{{ t(APP_ID, 'Last updated') }}</dt>
				<dd>{{ new Date(item.updatedAt * 1000).toLocaleString() }}</dd>
			</dl>
		</template>
	</section>
</template>

<style module>
.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	margin: 16px 0;
}

.actions {
	display: flex;
	gap: 8px;
}

.fields {
	display: grid;
	grid-template-columns: minmax(120px, 200px) 1fr;
	gap: 12px 16px;
}

.fields dt {
	color: var(--color-text-maxcontrast);
}

.fields dd {
	margin: 0;
}

.long {
	white-space: pre-wrap;
}
</style>
