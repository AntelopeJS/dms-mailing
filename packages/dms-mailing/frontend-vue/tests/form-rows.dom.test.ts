import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import FormFieldRow from '../app/build/components/FormFieldRow.vue'
import FormRows from '../app/build/components/FormRows.vue'
import { mount, slotStub, stubNuxtGlobals } from './helpers/nuxt-globals'

const FieldRowStub = defineComponent({
	props: {
		layout: { type: String, default: '' },
		label: { type: String, default: '' },
		labelFor: { type: String, default: undefined },
		required: { type: Boolean, default: false },
	},
	setup:
		(props, { slots }) =>
		() =>
			h(
				'div',
				{
					'data-field-row': '',
					'data-layout': props.layout,
					'data-label': props.label,
					'data-label-for': props.labelFor ?? '',
					'data-required': String(props.required),
				},
				[slots['label-extra']?.(), slots.default?.()],
			),
})

const FormFieldStub = defineComponent({
	props: {
		help: { type: String, default: undefined },
		error: { type: String, default: undefined },
	},
	setup:
		(props, { slots }) =>
		() =>
			h(
				'div',
				{
					'data-form-field': '',
					'data-help': props.help ?? '',
					'data-error': props.error ?? '',
				},
				[slots.default?.(), slots.help?.()],
			),
})

const GLOBALS = {
	DmsFieldRow: FieldRowStub,
	UFormField: FormFieldStub,
	DmsRequiredLegend: slotStub('DmsRequiredLegend'),
}

beforeEach(() => {
	stubNuxtGlobals()
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('FormFieldRow and FormRows', () => {
	it('renders a form row with a bound control id, label-extra, help and error', () => {
		const Host = defineComponent({
			setup: () => () =>
				h(FormRows, { hasRequired: true }, () => [
					h(
						FormFieldRow,
						{
							label: 'Slug',
							help: 'Used in code',
							error: 'Already taken',
							required: true,
						},
						{
							'label-extra': () => h('span', { 'data-extra': '' }, 'auto'),
							default: ({ id }: { id: string }) =>
								h('input', { id, 'data-control': '' }),
						},
					),
				]),
		})
		const { host, unmount } = mount(Host, {}, GLOBALS)
		const row = host.querySelector('[data-field-row]')
		const field = host.querySelector('[data-form-field]')
		const input = host.querySelector('[data-control]')
		expect(row?.getAttribute('data-layout')).toBe('form')
		expect(row?.getAttribute('data-label')).toBe('Slug')
		expect(row?.getAttribute('data-required')).toBe('true')
		expect(row?.getAttribute('data-label-for')).toBe(input?.getAttribute('id'))
		expect(field?.getAttribute('data-help')).toBe('Used in code')
		expect(field?.getAttribute('data-error')).toBe('Already taken')
		expect(host.querySelector('[data-extra]')?.textContent).toBe('auto')
		expect(host.textContent).toContain('dms.form.required_legend')
		unmount()
	})

	it('omits label-for when labelsControl is false and hides the legend when hasRequired is false', () => {
		const Host = defineComponent({
			setup: () => () =>
				h(FormRows, {}, () => [
					h(
						FormFieldRow,
						{ label: 'Start from', labelsControl: false },
						{ default: () => h('div', 'choices') },
					),
				]),
		})
		const { host, unmount } = mount(Host, {}, GLOBALS)
		const row = host.querySelector('[data-field-row]')
		expect(row?.getAttribute('data-label-for')).toBe('')
		expect(host.textContent).not.toContain('dms.form.required_legend')
		unmount()
	})
})
