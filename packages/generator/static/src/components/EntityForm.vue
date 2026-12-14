<!--
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { reactive, ref } from 'vue'
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import FieldInput from './FieldInput.vue'
import { ApiError, createItem, updateItem } from '../api'
import { APP_ID } from '../spec'
import type { EntityMeta, FieldValue, Item } from '../types'

const props = defineProps<{
	entity: EntityMeta
	item?: Item
	canCancel: boolean
}>()

const emit = defineEmits<{
	cancel: []
	saved: [item: Item]
}>()

// Start from the existing item, or from sensible defaults for a new one:
// required choices preselect their first option, switches start off.
const draft = reactive<Record<string, FieldValue>>(Object.fromEntries(props.entity.fields.map((field) => {
	if (props.item) {
		return [field.name, props.item[field.name] ?? null]
	}
	if (field.type === 'enum' && field.required) {
		return [field.name, field.options?.[0] ?? null]
	}
	if (field.type === 'boolean') {
		return [field.name, false]
	}
	return [field.name, null]
})))

const errors = ref<Record<string, string>>({})
const message = ref('')
const saving = ref(false)

async function submit() {
	errors.value = {}
	message.value = ''
	const missing = props.entity.fields.filter((f) => f.required && (draft[f.name] === null || draft[f.name] === ''))
	if (missing.length > 0) {
		errors.value = Object.fromEntries(missing.map((f) => [f.name, t(APP_ID, '{field} is required', { field: f.label })]))
		return
	}
	saving.value = true
	try {
		const saved = props.item
			? await updateItem(props.entity, props.item.id, { ...draft })
			: await createItem(props.entity, { ...draft })
		emit('saved', saved)
	} catch (e) {
		if (e instanceof ApiError) {
			errors.value = e.errors
		}
		message.value = (e as Error).message
	} finally {
		saving.value = false
	}
}
</script>

<template>
	<section>
		<h2>
			{{ item
				? t(APP_ID, 'Edit {label}', { label: entity.label.toLowerCase() })
				: t(APP_ID, 'New {label}', { label: entity.label.toLowerCase() }) }}
		</h2>

		<NcNoteCard v-if="message" type="error">
			{{ message }}
		</NcNoteCard>

		<form :class="$style.form" @submit.prevent="submit">
			<FieldInput
				v-for="field in entity.fields"
				:key="field.name"
				v-model="draft[field.name]"
				:field="field"
				:error="errors[field.name]" />

			<div :class="$style.actions">
				<NcButton v-if="canCancel" type="button" variant="tertiary" @click="emit('cancel')">
					{{ t(APP_ID, 'Cancel') }}
				</NcButton>
				<NcButton type="submit" variant="primary" :disabled="saving">
					{{ saving ? t(APP_ID, 'Saving…') : t(APP_ID, 'Save') }}
				</NcButton>
			</div>
		</form>
	</section>
</template>

<style module>
.form {
	max-width: 560px;
	margin-top: 16px;
}

.actions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	margin-top: 8px;
}
</style>
