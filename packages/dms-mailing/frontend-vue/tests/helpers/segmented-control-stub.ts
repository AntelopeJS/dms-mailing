import { defineComponent, h } from 'vue'

/** One segment, as `DmsSegmentedControl` takes it. */
export interface SegmentStubItem {
	value: string | number
	label: string
	ariaLabel?: string
}

interface SegmentedControlStubProps {
	items: SegmentStubItem[]
	modelValue?: string | number
}

/** `DmsSegmentedControl`: a native radio button per item, its `leading` slot first, that puts the item's value in the model when clicked. */
export const SegmentedControlStub = defineComponent(
	(props: SegmentedControlStubProps, { emit, slots }) =>
		() =>
			h(
				'div',
				{ role: 'radiogroup' },
				props.items.map((item) => {
					const active = props.modelValue === item.value
					return h(
						'button',
						{
							type: 'button',
							role: 'radio',
							'aria-checked': String(active),
							'aria-label': item.ariaLabel ?? item.label,
							onClick: () => emit('update:modelValue', item.value),
						},
						[slots.leading?.({ item, active }), item.label],
					)
				}),
			),
	{
		props: { items: Array, modelValue: [String, Number] },
		emits: ['update:modelValue'],
	},
)
