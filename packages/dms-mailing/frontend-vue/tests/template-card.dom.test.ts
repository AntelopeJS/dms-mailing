import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import TemplateCard from '../app/components/TemplateCard.vue'
import TemplateDrawer from '../app/components/TemplateDrawer.vue'
import type { TemplateContentResponse, TemplateRow } from '../app/types/mailing'
import { mailingReads, stubApiData } from './helpers/api-data'
import { stubAuthFetch } from './helpers/auth-fetch'
import {
	FORM_STUBS,
	flush,
	mount,
	slotStub,
	stubNuxtGlobals,
} from './helpers/nuxt-globals'

const StatusPillStub = defineComponent({
	props: {
		tone: { type: String, default: '' },
		label: { type: String, default: '' },
	},
	setup: (props) => () =>
		h('span', {
			'data-status-pill': '',
			'data-tone': props.tone,
			'data-label': props.label,
		}),
})

const GLOBALS = {
	DmsCardPanel: slotStub('DmsCardPanel'),
	DmsStatusPill: StatusPillStub,
	UButton: slotStub('UButton'),
	UTooltip: slotStub('UTooltip'),
	USkeleton: slotStub('USkeleton'),
	UIcon: slotStub('UIcon'),
}

const row = (overrides: Partial<TemplateRow>): TemplateRow => ({
	_id: 't1',
	slug: 'welcome',
	name: 'Welcome',
	status: 'draft',
	locales: 'en',
	updatedAt: '2026-10-07T10:00:00Z',
	updatedBy: 'Camille',
	attention: '',
	...overrides,
})

beforeEach(() => {
	stubNuxtGlobals()
	stubApiData()
	stubAuthFetch()
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('TemplateCard status pill', () => {
	it.each([
		[
			{ status: 'draft' as const },
			'neutral',
			'dms_mailing.templates.status.draft',
		],
		[
			{ status: 'live' as const },
			'success',
			'dms_mailing.templates.status.live',
		],
		[
			{ status: 'live' as const, isDraftPending: true },
			'info',
			'dms_mailing.templates.card.draft_changes',
		],
		[
			{ status: 'archived' as const },
			'warning',
			'dms_mailing.templates.status.archived',
		],
	])('renders %o with tone %s and label %s', (overrides, tone, label) => {
		const { host, unmount } = mount(
			TemplateCard,
			{ template: row(overrides) },
			GLOBALS,
		)
		const pill = host.querySelector('[data-status-pill]')
		expect(pill?.getAttribute('data-tone')).toBe(tone)
		expect(pill?.getAttribute('data-label')).toBe(label)
		unmount()
	})
})

function drawerDetail(template: TemplateRow): TemplateContentResponse {
	const locales = { en: { subject: 'Hi', preheader: '', blocks: [] } }
	return {
		template,
		content: { locales },
		publishedContent: { locales },
		hasDraft: false,
		version: 1,
		revision: 1,
		changes: [],
		variables: [],
		detectedVariables: [],
		testData: {},
		fallbackLocale: 'en',
		blockOnMissingVariables: false,
		categories: [],
		sender: { name: 'Acme', email: 'hello@acme.com', replyTo: '' },
	}
}

describe('TemplateDrawer status pill', () => {
	it.each([
		[
			{ status: 'draft' as const },
			'neutral',
			'dms_mailing.templates.status.draft',
		],
		[
			{ status: 'live' as const },
			'success',
			'dms_mailing.templates.status.live',
		],
		[
			{ status: 'live' as const, isDraftPending: true },
			'info',
			'dms_mailing.templates.card.draft_changes',
		],
		[
			{ status: 'archived' as const },
			'warning',
			'dms_mailing.templates.status.archived',
		],
	])('renders %o with tone %s and label %s', async (overrides, tone, label) => {
		stubApiData().respond(
			mailingReads(
				{
					templateContent: () => drawerDetail(row(overrides)),
					performance: () => null,
				},
				() => ({ categories: [] }),
			),
		)
		const { host, unmount } = mount(
			TemplateDrawer,
			{ templateId: 't1' },
			{
				...FORM_STUBS,
				...GLOBALS,
				DmsNoticeBanner: slotStub('DmsNoticeBanner'),
				MailingTemplatePreviewFrame: slotStub('MailingTemplatePreviewFrame'),
			},
		)
		await flush()
		const pill = host.querySelector('[data-status-pill]')
		expect(pill?.getAttribute('data-tone')).toBe(tone)
		expect(pill?.getAttribute('data-label')).toBe(label)
		unmount()
	})
})
