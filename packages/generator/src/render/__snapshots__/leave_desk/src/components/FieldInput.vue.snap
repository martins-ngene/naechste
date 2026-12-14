<!--
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDateTimePickerNative from '@nextcloud/vue/components/NcDateTimePickerNative'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextArea from '@nextcloud/vue/components/NcTextArea'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { parseDate, toDateString } from '../format'
import type { FieldMeta, FieldValue } from '../types'

const props = defineProps<{
	field: FieldMeta
	modelValue: FieldValue
	error?: string
}>()

const emit = defineEmits<{
	'update:modelValue': [value: FieldValue]
}>()

const label = computed(() => props.field.required ? `${props.field.label} *` : props.field.label)
const inputId = computed(() => `field-${props.field.name}`)

const text = computed({
	get: () => (props.modelValue ?? '') as string,
	set: (value: string) => emit('update:modelValue', value === '' ? null : value),
})

const number = computed({
	get: () => (props.modelValue ?? '') as number | string,
	set: (value: string | number) => emit('update:modelValue', value === '' ? null : Number(value)),
})

const checked = computed({
	get: () => props.modelValue === true,
	set: (value: boolean) => emit('update:modelValue', value),
})

const date = computed({
	get: () => {
		if (!props.modelValue) {
			return null
		}
		return props.field.type === 'date'
			? parseDate(String(props.modelValue))
			: new Date(String(props.modelValue))
	},
	set: (value: Date | null) => {
		if (!value || Number.isNaN(value.getTime())) {
			emit('update:modelValue', null)
		} else {
			emit('update:modelValue', props.field.type === 'date' ? toDateString(value) : value.toISOString())
		}
	},
})

const option = computed({
	get: () => (props.modelValue ?? null) as string | null,
	set: (value: string | null) => emit('update:modelValue', value ?? null),
})
</script>

<template>
	<div :class="$style.field">
		<NcTextField
			v-if="field.type === 'string'"
			v-model="text"
			:label="label"
			:error="!!error"
			:helper-text="error ?? field.description ?? ''"
			:maxlength="255" />
		<NcTextField
			v-else-if="field.type === 'number'"
			v-model="number"
			type="number"
			:label="label"
			:error="!!error"
			:helper-text="error ?? field.description ?? ''" />
		<NcTextArea
			v-else-if="field.type === 'text'"
			v-model="text"
			:label="label"
			:error="!!error"
			:helper-text="error ?? field.description ?? ''"
			resize="vertical" />
		<NcCheckboxRadioSwitch
			v-else-if="field.type === 'boolean'"
			v-model="checked"
			type="switch">
			{{ label }}
		</NcCheckboxRadioSwitch>
		<NcDateTimePickerNative
			v-else-if="field.type === 'date' || field.type === 'datetime'"
			:id="inputId"
			v-model="date"
			:type="field.type === 'date' ? 'date' : 'datetime-local'"
			:label="label" />
		<NcSelect
			v-else-if="field.type === 'enum'"
			v-model="option"
			:input-id="inputId"
			:input-label="label"
			:options="field.options ?? []"
			:clearable="!field.required" />
		<p v-if="error && (field.type === 'boolean' || field.type === 'date' || field.type === 'datetime' || field.type === 'enum')" :class="$style.error">
			{{ error }}
		</p>
	</div>
</template>

<style module>
.field {
	margin-bottom: 16px;
}

.error {
	color: var(--color-text-error, var(--color-error));
	margin-top: 4px;
}
</style>
