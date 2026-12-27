import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive } from 'vue'
import CategoriesInput from '../app/components/CategoriesInput.vue'
import {
	flush,
	mount,
	slotStub,
	stubNuxtGlobals,
	type Mounted,
} from './helpers/nuxt-globals'
import { stubApiData, type ApiDataStub } from './helpers/api-data'
import { IconButtonStub } from './helpers/icon-button-stub'
import type { StoredCategory } from '../app/types/mailing'

const CATEGORIES: StoredCategory[] = [
	{ id: 'orders', label: { en: 'Orders' }, icon: 'i-ph-package' },
	{ id: 'marketing', label: { en: 'Marketing' }, icon: 'i-ph-sparkle' },
]
const ROW_ERROR = 'dms_mailing.settings.categories.label_required'

const formErrors = reactive(new Map<string, string>())

interface FormFieldStubProps {
	name: string
	errorPattern?: RegExp
}

function fieldError(props: FormFieldStubProps): string | undefined {
	const match = [...formErrors].find(
		([name]) => name === props.name || props.errorPattern?.test(name),
	)
	return match?.[1]
}

const FormFieldStub = defineComponent({
	props: {
		name: { type: String, required: true },
		errorPattern: { type: RegExp, default: undefined },
	},
	setup:
		(props, { slots }) =>
		() =>
			h('div', { 'data-row': props.name }, [
				slots.default?.(),
				h(
					'div',
					{ 'data-slot': 'error' },
					slots.error?.({ error: fieldError(props) }),
				),
			]),
})

const GLOBALS = {
	UFormField: FormFieldStub,
	UButton: IconButtonStub,
	UPopover: slotStub('UPopover'),
	DmsEyebrowLabel: slotStub('DmsEyebrowLabel'),
	DmsInputText: slotStub('DmsInputText'),
}

/** A label input that types "Orders" when it is clicked. */
const OrdersInputStub = defineComponent({
	emits: ['update:modelValue'],
	setup:
		(_props, { emit }) =>
		() =>
			h('button', {
				'data-label': '',
				onClick: () => emit('update:modelValue', 'Orders'),
			}),
})

function mountInput(): Mounted {
	return mount(
		CategoriesInput,
		{ modelValue: CATEGORIES, initialValue: CATEGORIES },
		GLOBALS,
	)
}

function alerts(host: HTMLElement): HTMLElement[] {
	return [...host.querySelectorAll<HTMLElement>('[role="alert"]')]
}

describe('CategoriesInput', () => {
	let mounted: Mounted | undefined
	let api: ApiDataStub

	beforeEach(() => {
		stubNuxtGlobals()
		formErrors.clear()
		api = stubApiData()
		api.respond(() => ({ counts: {} }))
	})

	it('shows how many templates each category holds, read again once saved', async () => {
		api.respond(() => ({ counts: { orders: 2 } }))
		const saved = reactive({ value: CATEGORIES })
		mounted = mount(
			() =>
				h(CategoriesInput, {
					modelValue: saved.value,
					initialValue: saved.value,
				}),
			{},
			GLOBALS,
		)
		await flush()
		expect(mounted.host.textContent).toContain(
			'dms_mailing.settings.categories.usage count=2',
		)
		expect(api.reads).toEqual([
			{ url: '/api/mailing/settings/category-usage', query: {} },
		])
		api.respond(() => ({ counts: { orders: 3 } }))
		saved.value = [...CATEGORIES]
		await flush()
		expect(api.reads).toHaveLength(2)
		expect(mounted.host.textContent).toContain(
			'dms_mailing.settings.categories.usage count=3',
		)
	})

	afterEach(() => {
		mounted?.unmount()
		vi.unstubAllGlobals()
	})

	it('leaves the error line of a valid row empty', async () => {
		mounted = mountInput()
		await flush()
		expect(alerts(mounted.host)).toHaveLength(0)
		const lines = mounted.host.querySelectorAll('[data-slot="error"]')
		expect([...lines].every((line) => line.matches(':empty'))).toBe(true)
	})

	it('shows an error under the row it names only', async () => {
		mounted = mountInput()
		formErrors.set('categories.1.label', ROW_ERROR)
		await flush()
		const shown = alerts(mounted.host)
		expect(shown).toHaveLength(1)
		expect(shown[0]?.textContent?.trim()).toBe(ROW_ERROR)
		expect(shown[0]?.closest('[data-row]')?.getAttribute('data-row')).toBe(
			'categories.1.label',
		)
	})

	it('starts a new row with an icon no other row uses', async () => {
		mounted = mountInput()
		await flush()
		const add = mounted.host.querySelector<HTMLElement>(
			'button[label="dms_mailing.settings.categories.add"]',
		)
		add?.click()
		await flush()
		const pickers = mounted.host.querySelectorAll(
			'button[aria-label="dms_mailing.settings.categories.change_icon"]',
		)
		expect(pickers).toHaveLength(CATEGORIES.length + 1)
		expect(pickers[CATEGORIES.length]?.getAttribute('data-icon')).toBe(
			'i-ph-lock',
		)
	})

	it('gives a new category another id than one removed in the same edit', async () => {
		const emitted: StoredCategory[][] = []
		mounted = mount(
			CategoriesInput,
			{
				modelValue: CATEGORIES,
				initialValue: CATEGORIES,
				'onUpdate:modelValue': (value: StoredCategory[]) => emitted.push(value),
			},
			{
				...GLOBALS,
				DmsInputText: OrdersInputStub,
			},
		)
		await flush()
		const { host } = mounted
		const press = async (selector: string, index = 0) => {
			host.querySelectorAll<HTMLElement>(selector)[index]?.click()
			await flush()
		}
		await press('button[aria-label^="dms_mailing.settings.categories.remove"]')
		await press('button[label="dms_mailing.settings.categories.add"]')
		await press('[data-label]', 1)
		expect(emitted.at(-1)?.map((category) => category.id)).toEqual([
			'marketing',
			'orders-2',
		])
	})
})

describe('CategoriesInput list revision', () => {
	let mounted: Mounted | undefined

	beforeEach(() => {
		stubNuxtGlobals()
		stubApiData().respond(() => ({ counts: {} }))
	})

	afterEach(() => {
		mounted?.unmount()
		vi.unstubAllGlobals()
	})

	it('sends each saved category with the revision it was read with, the one a save answered from then on', async () => {
		const readAt = (list: StoredCategory[], revision: string) =>
			list.map((category) => ({ ...category, revision }))
		const form = reactive({
			value: readAt(CATEGORIES, 'first'),
			saved: readAt(CATEGORIES, 'first'),
		})
		mounted = mount(
			() =>
				h(CategoriesInput, {
					modelValue: form.value,
					initialValue: form.saved,
					'onUpdate:modelValue': (value: StoredCategory[]) => {
						form.value = value.map((category) => ({
							...category,
							revision: category.revision ?? '',
						}))
					},
				}),
			{},
			{ ...GLOBALS, DmsInputText: OrdersInputStub },
		)
		await flush()
		const { host } = mounted
		const label = (index: number) =>
			host.querySelectorAll<HTMLElement>('[data-label]')[index]
		const revisions = () => form.value.map((category) => category.revision)
		host
			.querySelector<HTMLElement>(
				'button[label="dms_mailing.settings.categories.add"]',
			)
			?.click()
		await flush()
		label(2)?.click()
		await flush()
		expect(revisions()).toEqual(['first', 'first', ''])

		const firstRow = label(0)
		form.saved = readAt(form.value, 'second')
		form.value = readAt(form.value, 'second')
		await flush()
		expect(label(0)).toBe(firstRow)
		label(0)?.click()
		await flush()
		expect(revisions()).toEqual(['second', 'second', 'second'])
	})
})
