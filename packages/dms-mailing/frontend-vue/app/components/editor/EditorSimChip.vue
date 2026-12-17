<script setup lang="ts">
interface Props {
	value: boolean
	/** Evaluated from the test data (Data mode): shown, not clickable. */
	isLocked?: boolean
}

interface ChipOption {
	value: boolean
	label: string
}

defineProps<Props>()
const emit = defineEmits<{ update: [boolean] }>()

const { t } = useI18n()

const options: ChipOption[] = [
	{ value: true, label: t('dms_mailing.editor.condition.simulate_true') },
	{ value: false, label: t('dms_mailing.editor.condition.simulate_false') },
]
</script>

<template>
	<span
		class="inline-flex rounded-sm border-thin border-(--ui-color-warning-600)/35 bg-default p-px"
		:title="
			isLocked
				? t('dms_mailing.editor.condition.sim_locked')
				: t('dms_mailing.editor.condition.sim_hint')
		"
		@click.stop
	>
		<UButton
			v-for="option in options"
			:key="String(option.value)"
			color="neutral"
			variant="link"
			class="text-2xs rounded px-1.5 py-0 leading-4 font-semibold disabled:opacity-100"
			:class="[
				option.value === value
					? 'bg-(--ui-color-warning-600) text-(--ui-bg) hover:text-(--ui-bg) disabled:text-(--ui-bg)'
					: 'text-(--ui-color-warning-800)/70 hover:text-(--ui-color-warning-800)/70 disabled:text-(--ui-color-warning-800)/70',
				isLocked ? 'disabled:cursor-default' : 'cursor-pointer',
			]"
			:disabled="isLocked"
			:label="option.label"
			@click="emit('update', option.value)"
		/>
	</span>
</template>
