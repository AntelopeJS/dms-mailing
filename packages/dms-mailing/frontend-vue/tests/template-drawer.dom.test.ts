import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DuplicateModal from '../app/components/DuplicateModal.vue'
import StarterGallery from '../app/components/StarterGallery.vue'
import TemplateDrawer from '../app/components/TemplateDrawer.vue'
import type {
	TemplateContentResponse,
	TemplateRow,
	TemplateStatus,
} from '../app/types/mailing'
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
import { mailingWrites, stubAuthFetch } from './helpers/auth-fetch'
import { elementWithAttribute, inputAt, submitForm } from './helpers/dom'
import { dropdownStub, type MenuItem } from './helpers/dropdown-stub'
import { expectDefined, query } from './helpers/narrow'

const api = {
	templateContent: vi.fn(),
	performance: vi.fn(),
	publish: vi.fn(),
	unpublish: vi.fn(),
	archive: vi.fn(),
	restore: vi.fn(),
	saveVariables: vi.fn(),
	listTemplates: vi.fn(),
	duplicate: vi.fn(),
	starters: vi.fn(),
	createTemplate: vi.fn(),
	saveTemplateDetails: vi.fn(),
}

function row(
	status: TemplateStatus,
	overrides: Partial<TemplateRow> = {},
): TemplateRow {
	return {
		_id: 't1',
		slug: 'order-confirmed',
		name: 'Order confirmation',
		status,
		updatedAt: '2026-10-07T10:00:00Z',
		updatedBy: 'Julie Martin',
		attention: '',
		...overrides,
	}
}

function detail(template: TemplateRow): TemplateContentResponse {
	const locales = { en: { subject: 'Hi', preheader: '', blocks: [] } }
	return {
		template,
		content: { locales },
		publishedContent: { locales },
		hasDraft: false,
		version: 12,
		revision: 3,
		changes: [],
		variables: [
			{ path: 'customer.firstName', type: 'string', required: true },
			{ path: 'customer.company', type: 'string', required: false },
		],
		detectedVariables: ['customer.firstName', 'order.trackingUrl'],
		publishedVariables: [
			{ path: 'customer.firstName', type: 'string', required: true },
			{ path: 'customer.company', type: 'string', required: false },
		],
		publishedDetectedVariables: ['customer.firstName', 'order.trackingUrl'],
		testData: {},
		fallbackLocale: 'en',
		blockOnMissingVariables: false,
		categories: [],
		sender: { name: 'Acme', email: 'hello@acme.com', replyTo: '' },
	}
}

let menuGroups: MenuItem[][] = []

const DropdownStub = dropdownStub((groups) => {
	menuGroups = groups
})

const selectMenuItem = (index: number) =>
	expectDefined(menuGroups.flat().at(index), `menu item ${index}`).onSelect()

const globals = {
	...FORM_STUBS,
	UDropdownMenu: DropdownStub,
	DmsNoticeBanner: slotStub('DmsNoticeBanner'),
	MailingTemplatePreviewFrame: slotStub('MailingTemplatePreviewFrame'),
	DmsCardPanel: slotStub('DmsCardPanel'),
	DmsEmptyState: slotStub('DmsEmptyState'),
}

let stubs: NuxtStubs

let starters: unknown[] = []

beforeEach(() => {
	stubs = stubNuxtGlobals()
	stubAuthFetch().respond(
		mailingWrites({
			publish: api.publish,
			unpublish: api.unpublish,
			archive: api.archive,
			restore: api.restore,
			saveVariables: api.saveVariables,
			duplicate: api.duplicate,
			createTemplate: api.createTemplate,
			saveTemplateDetails: api.saveTemplateDetails,
		}),
	)
	menuGroups = []
	starters = []
	stubApiData().respond(
		mailingReads(
			{
				templateContent: api.templateContent,
				performance: api.performance,
				listTemplates: api.listTemplates,
			},
			({ url }) => {
				if (url === '/api/mailing/templates/categories')
					return { categories: [] }
				if (url === '/api/mailing/templates/starters') return { starters }
				throw new Error(`unexpected read ${url}`)
			},
		),
	)
	api.performance.mockResolvedValue({
		id: 't1',
		slug: 'order-confirmed',
		sends: 6812,
		openRate: 71.9,
		problems: 2,
		lastSentAt: null,
		sources: [{ source: 'checkout', count: 6790 }],
		fallbacks: [{ requested: 'de', used: 'en', count: 4 }],
	})
	Object.values(api).forEach((fn) => fn.mockClear())
	api.publish.mockResolvedValue({ status: 'live', version: 13, changes: [] })
	api.archive.mockResolvedValue({ status: 'archived' })
	api.restore.mockResolvedValue({ status: 'draft' })
	api.saveVariables.mockImplementation(
		async (_id: string, body: { variables: unknown }) => ({
			variables: body.variables,
			revision: 4,
		}),
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

const labels = () => menuGroups.flat().map((item) => item.label)

describe('TemplateDrawer lifecycle', () => {
	it('offers only the valid lifecycle moves', async () => {
		api.templateContent.mockResolvedValue(detail(row('live')))
		const view = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		expect(labels()).toEqual([
			'dms_mailing.templates.lifecycle.unpublish',
			'dms_mailing.templates.lifecycle.archive',
			'dms_mailing.templates.actions.real_send',
		])
		view.unmount()
		api.templateContent.mockResolvedValue(detail(row('archived')))
		const archived = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		expect(labels()).toEqual(['dms_mailing.templates.lifecycle.restore'])
		archived.unmount()
	})

	it('confirms before publishing the pending draft, then reloads in place', async () => {
		api.templateContent.mockResolvedValue(
			detail(row('live', { isDraftPending: true })),
		)
		const onChanged = vi.fn()
		const view = mount(TemplateDrawer, { templateId: 't1', onChanged }, globals)
		await flush()
		selectMenuItem(0)
		await flush()
		expect(stubs.confirmations[0]?.title).toContain('lifecycle.publish_title')
		await expectDefined(stubs.confirmations[0]?.onConfirm)()
		expect(api.publish).toHaveBeenCalledWith('t1', { revision: undefined })
		await flush()
		expect(onChanged).toHaveBeenCalled()
		expect(api.templateContent).toHaveBeenCalledTimes(2)
		view.unmount()
	})

	it('restores at once and hands the row action its callback', async () => {
		api.templateContent.mockResolvedValue(detail(row('archived')))
		const onSuccessCallback = vi.fn()
		const view = mount(
			TemplateDrawer,
			{ rowData: row('archived'), onSuccessCallback },
			globals,
		)
		await flush()
		selectMenuItem(0)
		await flush()
		expect(stubs.confirmations).toEqual([])
		expect(api.restore).toHaveBeenCalledWith('t1', {})
		expect(onSuccessCallback).toHaveBeenCalled()
		view.unmount()
	})

	it('flags undeclared and unused variables, and declares one in the draft', async () => {
		api.templateContent.mockResolvedValue(detail(row('draft')))
		const view = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		const text = view.host.textContent ?? ''
		expect(text).toContain('order.trackingUrl')
		const pills = [...view.host.querySelectorAll('dmsstatuspill')].map((pill) =>
			pill.getAttribute('label'),
		)
		expect(pills).toContain('dms_mailing.templates.drawer.not_declared')
		expect(pills).toContain('dms_mailing.templates.drawer.unused')
		elementWithAttribute(
			view.host,
			'ubutton',
			'label',
			'dms_mailing.templates.drawer.declare',
		).click()
		await flush()
		const declaresTrackingUrl: unknown = expect.arrayContaining([
			{ path: 'order.trackingUrl', type: 'string', required: false },
		])
		expect(api.saveVariables).toHaveBeenCalledWith('t1', {
			variables: declaresTrackingUrl,
			revision: 3,
		})
		view.unmount()
	})
})

describe('TemplateDrawer contract and actions', () => {
	it('shows a live template its published contract, not the draft declarations', async () => {
		const live = detail(row('live', { isDraftPending: true }))
		api.templateContent.mockResolvedValue({
			...live,
			hasDraft: true,
			variables: [
				...live.variables,
				{ path: 'order.trackingUrl', type: 'url', required: true },
			],
			changes: [
				{ locale: '', kind: 'variable_added', variable: 'order.trackingUrl' },
			],
		})
		const view = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		const pills = [...view.host.querySelectorAll('dmsstatuspill')].map((pill) =>
			pill.getAttribute('label'),
		)
		expect(pills).toContain('dms_mailing.templates.drawer.not_declared')
		const buttons = [...view.host.querySelectorAll('ubutton')].map((button) =>
			button.getAttribute('label'),
		)
		expect(buttons).not.toContain('dms_mailing.templates.drawer.declare')
		const banners = [
			...view.host.querySelectorAll('[data-stub="DmsNoticeBanner"]'),
		].map((banner) => banner.getAttribute('title'))
		expect(banners).toContain('dms_mailing.templates.drawer.draft_declarations')
		view.unmount()
	})

	it('reloads after a real send made from its menu', async () => {
		vi.stubGlobal('useModal', () => ({
			open: () => ({
				result: Promise.resolve(true),
				patch: () => undefined,
			}),
		}))
		api.templateContent.mockResolvedValue(detail(row('live')))
		const onChanged = vi.fn()
		const view = mount(TemplateDrawer, { templateId: 't1', onChanged }, globals)
		await flush()
		selectMenuItem(-1)
		await flush()
		expect(api.templateContent).toHaveBeenCalledTimes(2)
		expect(onChanged).toHaveBeenCalled()
		view.unmount()
	})
})

describe('TemplateDrawer details', () => {
	it('opens the send log narrowed to the template', async () => {
		api.templateContent.mockResolvedValue(detail(row('live')))
		const view = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		elementWithAttribute(
			view.host,
			'ubutton',
			'label',
			'dms_mailing.templates.drawer.open_send_log',
		).click()
		expect(stubs.navigations).toEqual([
			{
				path: '/modules/mailing/sends',
				query: { template: 'order-confirmed' },
			},
		])
		view.unmount()
	})

	it('writes a complete SendTemplate call', async () => {
		api.templateContent.mockResolvedValue({
			...detail(row('live')),
			testData: { customer: { firstName: 'Sofie' } },
		})
		const view = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		const snippet = view.host.querySelector('pre')?.textContent ?? ''
		expect(snippet).toContain('await SendTemplate("order-confirmed", {')
		expect(snippet).toContain('tenantId,')
		expect(snippet).toContain('locale: "en",')
		expect(snippet).toContain('firstName: "Sofie"')
		expect(snippet).toContain('trackingUrl:')
		expect(snippet).not.toContain('company')
		view.unmount()
	})

	it('renames the template in place', async () => {
		api.templateContent.mockResolvedValue(detail(row('draft')))
		api.saveTemplateDetails.mockResolvedValue(1)
		const view = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		elementWithAttribute(
			view.host,
			'ubutton',
			'aria-label',
			'dms_mailing.templates.drawer.rename',
		).click()
		await flush()
		await typeInto(
			query(view.host, 'form input', HTMLInputElement),
			'  Order shipped ',
		)
		submitForm(view.host)
		await flush()
		expect(api.saveTemplateDetails).toHaveBeenCalledWith('t1', {
			name: 'Order shipped',
			slug: 'order-confirmed',
			category: null,
		})
		view.unmount()
	})

	it('opens the editor on the missing locale and lists the callers', async () => {
		api.templateContent.mockResolvedValue(detail(row('live')))
		const view = mount(TemplateDrawer, { templateId: 't1' }, globals)
		await flush()
		const segmented = view.host.querySelector('dmssegmentedcontrol')
		expect(segmented).not.toBeNull()
		expect(
			view.host.querySelectorAll('dmslistrow')[0]?.getAttribute('title'),
		).toBe('checkout')
		expect(
			view.host.querySelectorAll('dmslistrow')[1]?.getAttribute('title'),
		).toBe('DE → EN')
		view.unmount()
	})
})

describe('TemplateDrawer figures', () => {
	const figures = (source: string) => ({
		sends: 5,
		openRate: 60,
		sources: [{ source, count: 5 }],
		fallbacks: [],
	})
	let answers: Array<(answer: ReturnType<typeof figures>) => void> = []
	const figuresLoading = (host: HTMLElement) =>
		query(host, 'dmsstatgroup', HTMLElement).getAttribute('loading')
	const firstSource = (host: HTMLElement) =>
		host.querySelector('dmslistrow')?.getAttribute('title')

	beforeEach(() => {
		answers = []
		api.performance.mockImplementation(
			() => new Promise((resolve) => answers.push(resolve)),
		)
	})

	it('shows the content at once, and the figures on their way as loading, not as none', async () => {
		api.templateContent.mockResolvedValue(detail(row('live')))
		const view = mount(TemplateDrawer, { rowData: row('live') }, globals)
		await flush()
		expect(view.host.textContent).toContain('v12')
		expect(figuresLoading(view.host)).toBe('true')
		expect(view.host.textContent).not.toContain('drawer.no_sources')
		answers[0]?.(figures('checkout'))
		await flush()
		expect(figuresLoading(view.host)).toBe('false')
		expect(firstSource(view.host)).toBe('checkout')
		view.unmount()
	})

	it('reads the figures again after a change made while they are on their way', async () => {
		api.templateContent.mockResolvedValue(detail(row('live')))
		const view = mount(TemplateDrawer, { rowData: row('live') }, globals)
		await flush()
		selectMenuItem(0)
		await flush()
		answers[0]?.(figures('before'))
		await flush()
		expect(figuresLoading(view.host)).toBe('true')
		answers[1]?.(figures('after'))
		await flush()
		expect(firstSource(view.host)).toBe('after')
		view.unmount()
	})

	it('ends the wait silently when the figures cannot be read', async () => {
		api.templateContent.mockReturnValue(new Promise(() => {}))
		api.performance.mockRejectedValue(new Error('no figures'))
		const view = mount(TemplateDrawer, { rowData: row('live') }, globals)
		await flush()
		expect(figuresLoading(view.host)).toBe('false')
		expect(stubs.toasts).toEqual([])
		view.unmount()
	})
})

describe('DuplicateModal', () => {
	it('prefills a free copy name and slug, then opens the copy', async () => {
		api.listTemplates.mockResolvedValue({
			results: [
				row('live'),
				row('live', {
					_id: 't2',
					slug: 'dms-mailing-duplicate-copy-name-name-order-confirmation',
				}),
			],
			total: 2,
		})
		api.duplicate.mockResolvedValue({ id: 'copy-id' })
		const view = mount(DuplicateModal, { templateId: 't1' }, globals)
		await flush()
		const name = inputAt(view.host, 0)
		const slug = inputAt(view.host, 1)
		expect(name.value).toBe(
			'dms_mailing.duplicate.copy_name name=Order confirmation',
		)
		expect(slug.value).toBe(
			'dms-mailing-duplicate-copy-name-name-order-confirmation-2',
		)
		await typeInto(name, 'Order confirmation (B2B)')
		expect(slug.value).toBe('order-confirmation-b2b')
		submitForm(view.host)
		await flush()
		expect(api.duplicate).toHaveBeenCalledWith('t1', {
			slug: 'order-confirmation-b2b',
			name: 'Order confirmation (B2B)',
		})
		expect(stubs.navigations).toEqual([
			{ path: '/modules/mailing/templates/copy-id', query: {} },
		])
		view.unmount()
	})

	it('prefills a valid copy of a template with a long name', async () => {
		const long = row('live', { name: 'x'.repeat(120), slug: 'x'.repeat(64) })
		api.listTemplates.mockResolvedValue({ results: [long], total: 1 })
		const view = mount(DuplicateModal, { templateId: 't1' }, globals)
		await flush()
		const name = inputAt(view.host, 0)
		const slug = inputAt(view.host, 1)
		expect(name.value.length).toBeLessThanOrEqual(120)
		expect(name.value).toContain('dms_mailing.duplicate.copy_name')
		expect(slug.value.length).toBeLessThanOrEqual(64)
		view.unmount()
	})
})

describe('StarterGallery', () => {
	beforeEach(() => {
		starters = [
			{
				id: 'order-confirmed',
				name: 'Order confirmation',
				slug: 'order-confirmed',
				category: 'orders',
				locales: ['en'],
			},
		]
	})

	it('creates a starter as a draft and opens it', async () => {
		api.createTemplate.mockResolvedValue({ _id: 'new-id' })
		const view = mount(StarterGallery, {}, globals)
		await flush()
		query(view.host, '[data-stub="DmsCardPanel"]', HTMLElement).click()
		await flush()
		expect(api.createTemplate).toHaveBeenCalledWith({
			name: 'Order confirmation',
			slug: 'order-confirmed',
			category: undefined,
			starterId: 'order-confirmed',
		})
		expect(stubs.navigations).toEqual([
			{ path: '/modules/mailing/templates/new-id', query: {} },
		])
		view.unmount()
	})

	it('falls back to the new template dialog when the slug is taken', async () => {
		api.createTemplate.mockRejectedValue({ statusCode: 409 })
		const view = mount(StarterGallery, {}, globals)
		await flush()
		query(view.host, '[data-stub="DmsCardPanel"]', HTMLElement).click()
		await flush()
		expect(stubs.modalCalls[0]?.componentOptions).toEqual({
			initialName: 'Order confirmation',
			initialStarterId: 'order-confirmed',
		})
		view.unmount()
	})
})
