import { defineComponent, h } from 'vue'

/** `DmsRadioRow`: a native radio in a label, showing its slots, that puts `value` in its model once picked. */
export const RadioRowStub = defineComponent({
	props: {
		value: { type: [String, Number], required: true },
		modelValue: { type: [String, Number], default: undefined },
	},
	emits: ['update:modelValue'],
	setup:
		(props, { emit, slots }) =>
		() =>
			h('label', { 'data-stub': 'DmsRadioRow' }, [
				h('input', {
					type: 'radio',
					value: props.value,
					checked: props.modelValue === props.value,
					onChange: () => emit('update:modelValue', props.value),
				}),
				slots.media?.(),
				slots.label?.(),
				slots.description?.(),
			]),
})
