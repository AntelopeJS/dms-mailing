<script setup lang="ts">
import { useId } from 'vue'
import type { VNode } from 'vue'

/**
 * One field of a hand-built form, drawn as a DMS form draws its rows
 * (`FormEntries` / `FormFieldControl`): a `DmsFieldRow` holding the label and
 * required mark, and a label-less `UFormField` holding the control, help line
 * and error.
 */
interface FormFieldRowProps {
	label: string
	/** Under the control, replaced by the error while there is one. */
	help?: string
	/** Already translated; marks the control invalid. */
	error?: string | null
	required?: boolean
	/**
	 * Whether the label names the control the default slot binds the id to;
	 * off for a group of controls (cards, a Stripe element).
	 */
	labelsControl?: boolean
}

interface FormFieldRowControl {
	/** Id of the control, the one the label points to. */
	id: string
}

interface FormFieldRowSlots {
	/** The control; bind `id` onto it. */
	default?: (control: FormFieldRowControl) => VNode[]
	/** Replaces the help line (rich text, an icon). */
	help?: () => VNode[]
	/** Inline after the label (a badge). */
	'label-extra'?: () => VNode[]
}

const props = withDefaults(defineProps<FormFieldRowProps>(), {
	error: null,
	required: false,
	labelsControl: true,
})
const slots = defineSlots<FormFieldRowSlots>()

const controlId = useId()
</script>

<template>
	<DmsFieldRow
		layout="form"
		spacing="row"
		:label="props.label"
		:label-for="props.labelsControl ? controlId : undefined"
		:required="props.required"
	>
		<template v-if="slots['label-extra']" #label-extra>
			<slot name="label-extra" />
		</template>
		<UFormField
			:help="props.help"
			:error="props.error ?? undefined"
			class="min-w-0"
		>
			<slot :id="controlId" />
			<template v-if="slots.help" #help>
				<slot name="help" />
			</template>
		</UFormField>
	</DmsFieldRow>
</template>
