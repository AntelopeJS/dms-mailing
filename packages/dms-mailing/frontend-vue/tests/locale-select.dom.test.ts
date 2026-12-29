import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import LocaleSelect from '../app/components/LocaleSelect.vue'
import { flush, mount, stubNuxtGlobals } from './helpers/nuxt-globals'

interface SelectItem {
	label: string
	value: string
}

let receivedItems: SelectItem[] = []
let onSelect: ((value: string) => void) | undefined

const SelectStub = defineComponent(
	(props: { modelValue?: string; items?: SelectItem[] }, { emit }) =>
		() => {
			receivedItems = props.items ?? []
			onSelect = (value: string) => emit('update:modelValue', value)
			return h('div', { 'data-selected': props.modelValue ?? '' })
		},
	{ props: { modelValue: String, items: Array }, emits: ['update:modelValue'] },
)

const reported: Array<string | undefined> = []

beforeEach(() => {
	receivedItems = []
	onSelect = undefined
	reported.length = 0
	stubNuxtGlobals()
	vi.stubGlobal('useControlError', () => ({
		report: (message: string | undefined) => reported.push(message),
	}))
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('LocaleSelect', () => {
	it('lists workspace locales with labels and emits changes without reporting an error', async () => {
		const selected = ref('en')
		const Host = defineComponent({
			setup: () => () =>
				h(LocaleSelect, {
					modelValue: selected.value,
					'onUpdate:modelValue': (value: string) => {
						selected.value = value
					},
				}),
		})
		const { host, unmount } = mount(Host, {}, { DmsInputSelect: SelectStub })
		await flush()
		expect(receivedItems.map((item) => item.value)).toEqual(['en', 'fr', 'de'])
		expect(receivedItems[0]?.label).toContain('(EN)')
		expect(reported.at(-1)).toBeUndefined()
		expect(host.textContent).toContain('EN, FR, DE')
		onSelect?.('fr')
		await flush()
		expect(selected.value).toBe('fr')
		unmount()
	})

	it('appends a foreign stored locale and reports it as outside the workspace', async () => {
		const { unmount } = mount(
			LocaleSelect,
			{ modelValue: 'es' },
			{ DmsInputSelect: SelectStub },
		)
		await flush()
		expect(receivedItems.map((item) => item.value)).toEqual([
			'en',
			'fr',
			'de',
			'es',
		])
		expect(receivedItems[3]?.label).toContain('(ES)')
		expect(reported.at(-1)).toBe('dms_mailing.settings.locale.not_in_workspace')
		unmount()
	})
})
