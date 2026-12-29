import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NewTemplateModal from '../app/components/NewTemplateModal.vue'
import { useApiErrorPresenter } from '../../node_modules/@antelopejs/dms/frontend-vue/layers/dms-core/app/composables/useApiErrorPresenter'
import {
	FORM_STUBS,
	flush,
	mount,
	slotStub,
	stubNuxtGlobals,
	typeInto,
	type NuxtStubs,
} from './helpers/nuxt-globals'
import { mailingReads, stubApiData } from './helpers/api-data'
import { inputAt, elementWithText, submitForm } from './helpers/dom'
import { expectDefined, query, queryAll } from './helpers/narrow'
import { RadioRowStub } from './helpers/radio-row-stub'
import {
	mailingWrites,
	stubAuthFetch,
	type AuthFetchStub,
} from './helpers/auth-fetch'

const api = {
	listTemplates: vi.fn(),
	starters: vi.fn(),
	createTemplate: vi.fn(),
}

const globals = {
	...FORM_STUBS,
	DmsRadioRow: RadioRowStub,
	MailingTemplatePreviewFrame: slotStub('MailingTemplatePreviewFrame'),
}

const TILE = '[data-stub="DmsRadioRow"]'

/** Picks the source tile whose text holds `text`, through its radio. */
function pickTile(host: HTMLElement, text: string): void {
	query(elementWithText(host, TILE, text), 'input', HTMLInputElement).click()
}

let stubs: NuxtStubs
let writes: AuthFetchStub

beforeEach(() => {
	stubs = stubNuxtGlobals()
	writes = stubAuthFetch()
	writes.respond(mailingWrites({ createTemplate: api.createTemplate }))
	api.listTemplates.mockResolvedValue({
		results: [
			{
				_id: 't1',
				name: 'Welcome',
				slug: 'welcome',
				status: 'live',
				category: 'account',
			},
		],
		total: 1,
	})
	api.starters.mockResolvedValue({
		starters: [
			{
				id: 'invoice-ready',
				name: 'Invoice available',
				slug: 'invoice-ready',
				category: 'billing',
				locales: ['en'],
			},
		],
	})
	stubApiData().respond(
		mailingReads(
			{ listTemplates: api.listTemplates, starters: api.starters },
			({ url }) => {
				if (url !== '/api/mailing/templates/categories')
					throw new Error(`unexpected read ${url}`)
				return {
					categories: [
						{ id: 'billing', label: 'Billing', icon: 'i-ph-file-text' },
					],
				}
			},
		),
	)
	api.createTemplate.mockResolvedValue({ _id: 'new-id' })
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

const fields = (host: HTMLElement) =>
	queryAll(host, '[data-stub="UFormField"]', HTMLElement)
const slugError = (host: HTMLElement) =>
	expectDefined(fields(host)[1]).getAttribute('error')

describe('NewTemplateModal form', () => {
	it.each([false, true])(
		'shows one translated warning for a JSON 403, core already presented %s',
		async (alreadyPresented) => {
			const data = { message: 'error.read_only_demo', severity: 'warning' }
			const error = {
				response: new Response(JSON.stringify(data), { status: 403 }),
				data,
			}
			api.createTemplate.mockImplementation(() => {
				if (alreadyPresented)
					useApiErrorPresenter().presentError(error, {
						fallbackKey: 'error.500.description',
					})
				return Promise.reject(error)
			})
			const view = mount(NewTemplateModal, { initialName: 'Refund' }, globals)
			await flush()
			submitForm(view.host)
			await flush()
			expect(stubs.toasts).toHaveLength(1)
			expect(stubs.toasts[0]).toMatchObject({
				title: 'Read-only demo, changes are not saved',
				color: 'warning',
			})
			expect(stubs.navigations).toEqual([])
			expect(
				view.host.querySelector('[type="submit"]')?.getAttribute('loading'),
			).toBe('false')
			view.unmount()
		},
	)

	it('derives the slug from the name until the slug is edited', async () => {
		const view = mount(NewTemplateModal, {}, globals)
		await flush()
		const name = inputAt(view.host, 0)
		const slug = inputAt(view.host, 1)
		await typeInto(name, 'Quote accepted')
		expect(slug.value).toBe('quote-accepted')
		await typeInto(slug, 'quote-ok')
		await typeInto(name, 'Quote accepted for real')
		expect(slug.value).toBe('quote-ok')
		view.unmount()
	})

	it('asks for a slug when the name gives none, and derives it again once cleared', async () => {
		const view = mount(NewTemplateModal, {}, globals)
		await flush()
		const name = inputAt(view.host, 0)
		const slug = inputAt(view.host, 1)
		await typeInto(name, '日本語のテンプレート')
		expect(slugError(view.host)).toBe(
			'dms_mailing.new_template.slug_from_name_empty',
		)
		await typeInto(name, 'Quote accepted')
		await typeInto(slug, 'quote-ok')
		await typeInto(slug, '')
		expect(slug.value).toBe('quote-accepted')
		await typeInto(name, 'Quote refused')
		expect(slug.value).toBe('quote-refused')
		view.unmount()
	})

	it('lists the starters apart from the templates to copy, archived ones left out', async () => {
		api.listTemplates.mockResolvedValue({
			results: [
				{ _id: 't1', name: 'Welcome', slug: 'welcome', status: 'live' },
				{ _id: 't2', name: 'Invoice', slug: 'invoice', status: 'draft' },
				{ _id: 't3', name: 'Old', slug: 'old', status: 'archived' },
			],
			total: 3,
		})
		const view = mount(NewTemplateModal, {}, globals)
		await flush()
		const titles = () =>
			[...view.host.querySelectorAll('section')].map((section) =>
				[...section.querySelectorAll(TILE)].map(
					(tile) => tile.querySelector('span:nth-of-type(2)')?.textContent,
				),
			)
		expect(titles()).toEqual([
			['dms_mailing.templates.start_from.blank', 'Invoice available'],
			['Welcome', 'Invoice'],
		])
		const search = queryAll(
			view.host,
			'input:not([type="radio"])',
			HTMLInputElement,
		)[2]
		await typeInto(expectDefined(search), 'welc')
		expect(titles()[1]).toEqual(['Welcome'])
		view.unmount()
	})
})

describe('NewTemplateModal submit', () => {
	it('refuses a taken slug inline, before the server does', async () => {
		const view = mount(NewTemplateModal, { initialName: 'Welcome' }, globals)
		await flush()
		expect(slugError(view.host)).toBe('dms_mailing.templates.slug_errors.taken')
		submitForm(view.host)
		await flush()
		expect(writes.calls).toEqual([])
		view.unmount()
	})

	it('creates from a starter and opens the editor of the new template', async () => {
		const view = mount(NewTemplateModal, {}, globals)
		await flush()
		pickTile(view.host, 'Invoice available')
		await flush()
		expect(inputAt(view.host, 0).value).toBe('Invoice available')
		submitForm(view.host)
		await flush()
		expect(api.createTemplate).toHaveBeenCalledWith({
			name: 'Invoice available',
			slug: 'invoice-available',
			category: 'billing',
			starterId: 'invoice-ready',
		})
		expect(stubs.navigations).toEqual([
			{ path: '/modules/mailing/templates/new-id', query: {} },
		])
		view.unmount()
	})

	it('marks the slug taken when the server answers 409', async () => {
		api.createTemplate.mockRejectedValue({ statusCode: 409 })
		const view = mount(NewTemplateModal, { initialName: 'Refund' }, globals)
		await flush()
		submitForm(view.host)
		await flush()
		expect(slugError(view.host)).toBe('dms_mailing.templates.slug_errors.taken')
		expect(stubs.toasts).toEqual([])
		view.unmount()
	})

	it('copies an existing template when one is picked', async () => {
		const onSuccessCallback = vi.fn()
		const view = mount(
			NewTemplateModal,
			{ initialName: 'Welcome B2B', onSuccessCallback },
			globals,
		)
		await flush()
		pickTile(view.host, 'welcome')
		submitForm(view.host)
		await flush()
		expect(api.createTemplate).toHaveBeenCalledWith({
			name: 'Welcome B2B',
			slug: 'welcome-b2b',
			sourceTemplateId: 't1',
		})
		expect(onSuccessCallback).toHaveBeenCalled()
		view.unmount()
	})

	it('sends no category when left uncategorised', async () => {
		const view = mount(
			NewTemplateModal,
			{ initialName: 'Plain welcome' },
			globals,
		)
		await flush()
		submitForm(view.host)
		await flush()
		expect(api.createTemplate).toHaveBeenCalledWith({
			name: 'Plain welcome',
			slug: 'plain-welcome',
		})
		view.unmount()
	})
})
