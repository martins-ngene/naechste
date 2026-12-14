<!--
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { listItems } from '../api'
import { formatValue } from '../format'
import { APP_ID } from '../spec'
import type { EntityMeta, FieldMeta, Item } from '../types'

const props = defineProps<{
	entity: EntityMeta
	canCreate: boolean
	canOpen: boolean
}>()

defineEmits<{
	create: []
	open: [id: number]
}>()

const items = ref<Item[]>([])
const loading = ref(true)
const error = ref('')

const columns = computed<FieldMeta[]>(() => props.entity.listFields
	.map((name) => props.entity.fields.find((f) => f.name === name))
	.filter((f): f is FieldMeta => f !== undefined))

onMounted(async () => {
	try {
		items.value = await listItems(props.entity)
	} catch (e) {
		error.value = (e as Error).message
	} finally {
		loading.value = false
	}
})
</script>

<template>
	<section>
		<header :class="$style.header">
			<h2>{{ entity.labelPlural }}</h2>
			<NcButton v-if="canCreate" variant="primary" @click="$emit('create')">
				{{ t(APP_ID, 'New {label}', { label: entity.label.toLowerCase() }) }}
			</NcButton>
		</header>

		<NcLoadingIcon v-if="loading" :size="32" />
		<NcNoteCard v-else-if="error" type="error">
			{{ error }}
		</NcNoteCard>
		<NcEmptyContent
			v-else-if="items.length === 0"
			:name="t(APP_ID, 'No {items} yet', { items: entity.labelPlural.toLowerCase() })"
			:description="canCreate ? t(APP_ID, 'Create the first one to get started.') : ''" />
		<table v-else :class="$style.table">
			<thead>
				<tr>
					<th v-for="field in columns" :key="field.name" scope="col">
						{{ field.label }}
					</th>
				</tr>
			</thead>
			<tbody>
				<tr
					v-for="item in items"
					:key="item.id"
					:class="{ [$style.clickable]: canOpen }"
					:tabindex="canOpen ? 0 : undefined"
					@click="canOpen && $emit('open', item.id)"
					@keydown.enter="canOpen && $emit('open', item.id)">
					<td v-for="field in columns" :key="field.name">
						{{ formatValue(item[field.name], field) }}
					</td>
				</tr>
			</tbody>
		</table>
	</section>
</template>

<style module>
.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 16px;
}

.table {
	width: 100%;
	border-collapse: collapse;
}

.table th,
.table td {
	text-align: start;
	padding: 10px 8px;
	border-bottom: 1px solid var(--color-border);
}

.table th {
	color: var(--color-text-maxcontrast);
	font-weight: normal;
}

.clickable {
	cursor: pointer;
}

.clickable:hover,
.clickable:focus-visible {
	background-color: var(--color-background-hover);
}
</style>
