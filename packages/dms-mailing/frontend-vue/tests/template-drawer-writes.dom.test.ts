import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CategoryInput from '../app/components/CategoryInput.vue'
import TemplateDrawer from '../app/components/TemplateDrawer.vue'
import TemplatePreviewFrame from '../app/components/TemplatePreviewFrame.vue'
import VersionHistory from '../app/components/VersionHistory.vue'
import type { TemplateRow } from '../app/types/mailing'
import { mailingReads, stubApiData } from './helpers/api-data'
import { mailingWrites, stubAuthFetch } from './helpers/auth-fetch'
import { elementWithText } from './helpers/dom'
import { dropdownStub, type MenuItem } from './helpers/dropdown-stub'
import { EDITED_TEMPLATE } from './helpers/editor-host'
import { expectDefined } from './helpers/narrow'
import {
	flush,
	FORM_STUBS,
	mount,
	slotStub,
	stubNuxtGlobals,
	type ConfirmCall,
} from './helpers/nuxt-globals'
import { SegmentedControlStub } from './helpers/segmented-control-stub'

const api = {
	templateContent: vi.fn(),
	versions: vi.fn(),
	preview: vi.fn(),
	publish: vi.fn(),
	saveTemplateDetails: vi.fn(),
}

const detail = (changes: Partial<TemplateRow>) => ({
	...EDITED_TEMPLATE,
	template: { ...EDITED_TEMPLATE.template, ...changes },
})

let categories: unknown[] = []
let menuGroups: MenuItem[][] = []

const globals = {
	...FORM_STUBS,
	UDropdownMenu: dropdownStub((groups) => {
		menuGroups = groups
	}),
}

beforeEach(() => {
	stubNuxtGlobals()
	categories = []
	menuGroups = []
	Object.values(api).forEach((fn) => fn.mockReset())
	stubAuthFetch().respond(
		mailingWrites({
			preview: api.preview,
			publish: api.publish,
			saveTemplateDetails: api.saveTemplateDetails,
		}),
	)
	stubApiData().respond(
		mailingReads(
			{ templateContent: api.templateContent, versions: api.versions },
			({ url }) =>
				url.endsWith('/performance')
					? Promise.reject(new Error('no performance read'))
					: { categories },
		),
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('TemplateDrawer after a write', () => {
	it('shows the e-mail and the history of the version just published', async () => {
		vi.stubGlobal('useConfirm', () => ({
			confirm: async ({ onConfirm }: ConfirmCall) => {
				await onConfirm?.()
				return true
			},
		}))
		let version = 1
		const versionRow = (published: number) => ({
			version: published,
			publishedAt: '2026-10-07T10:00:00Z',
			publishedBy: 'Julie',
			locales: 'en',
			changes: [],
			variables: [],
		})
		api.templateContent.mockImplementation(() => ({
			...detail({ isDraftPending: version === 1 }),
			version,
		}))
		api.versions.mockImplementation(() => ({
			versions: Array.from({ length: version }, (_, index) =>
				versionRow(version - index),
			),
		}))
		api.preview.mockImplementation(() => ({ html: `<p>v${version}</p>` }))
		api.publish.mockImplementation(() => {
			version = 2
			return { status: 'live', version, changes: [] }
		})
		const view = mount(
			TemplateDrawer,
			{ templateId: 't1' },
			{
				...globals,
				UTabs: SegmentedControlStub,
				DmsListRow: slotStub('DmsListRow'),
				MailingTemplatePreviewFrame: TemplatePreviewFrame,
				MailingVersionHistory: VersionHistory,
			},
		)
		await flush()
		elementWithText(view.host, 'button', 'dms_mailing.history.tab').click()
		await flush()
		await vi.waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1))
		expectDefined(menuGroups.flat().at(0), 'the publish entry').onSelect()
		await vi.waitFor(() =>
			expect(
				view.host.querySelector('iframe')?.getAttribute('srcdoc'),
			).toContain('v2'),
		)
		expect(
			view.host.querySelectorAll('[label="dms_mailing.history.live"]'),
		).toHaveLength(1)
		view.unmount()
	})

	it('shows the stored category again when the new one is refused', async () => {
		categories = [
			{ id: 'orders', label: 'Orders', icon: '' },
			{ id: 'billing', label: 'Billing', icon: '' },
		]
		api.templateContent.mockResolvedValue(detail({ category: 'orders' }))
		api.saveTemplateDetails.mockRejectedValue({ statusCode: 500 })
		const view = mount(
			TemplateDrawer,
			{ templateId: 't1' },
			{
				...globals,
				MailingCategoryInput: CategoryInput,
				DmsInputSelect: SegmentedControlStub,
			},
		)
		await flush()
		elementWithText(view.host, 'button[role="radio"]', 'Billing').click()
		await flush()
		expect(api.saveTemplateDetails).toHaveBeenCalled()
		expect(
			view.host.querySelector('[aria-checked="true"]')?.textContent,
		).toContain('Orders')
		view.unmount()
	})
})
