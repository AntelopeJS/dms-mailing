import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, type Component } from 'vue'
import RealSendModal from '../app/components/RealSendModal.vue'
import RenderingModal from '../app/components/RenderingModal.vue'
import SendDrawer from '../app/components/SendDrawer.vue'
import TemplateDrawer from '../app/components/TemplateDrawer.vue'
import VersionHistory from '../app/components/VersionHistory.vue'
import type {
	SendRow,
	TemplateContentResponse,
	TemplateStatus,
} from '../app/types/mailing'
import {
	mailingReads,
	stubApiData,
	stubRegionalFormat,
} from './helpers/api-data'
import { stubAuthFetch } from './helpers/auth-fetch'
import {
	FORM_STUBS,
	flush,
	mount,
	slotStub,
	stubNuxtGlobals,
	type MountProps,
} from './helpers/nuxt-globals'

/** September 27 in UTC and in Europe, still September 26 in New York. */
const LATE = '2026-09-27T02:15:00Z'
const READER_ZONE = 'America/New_York'

const SEND: SendRow = {
	_id: 's1',
	templateId: 't1',
	templateSlug: 'invoice',
	locale: 'en',
	templateVersion: 1,
	recipientEmail: 'marc@example.test',
	recipientName: 'Marc',
	status: 'sent',
	providerMessageId: 'm1',
	latencyMs: 10,
	source: '',
	json_variables: '{}',
	opens: 0,
	clicks: 0,
	createdAt: LATE,
	isTest: false,
}

function detail(status: TemplateStatus): TemplateContentResponse {
	const content = {
		locales: { en: { subject: 'Hi', preheader: '', blocks: [] } },
	}
	return {
		template: {
			_id: 't1',
			slug: 'invoice',
			name: 'Invoice',
			status,
			updatedAt: LATE,
			updatedBy: 'Hugo Bernard',
			publishedAt: LATE,
			attention: '',
		},
		content,
		publishedContent: status === 'live' ? content : null,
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

interface ListedItem {
	id: string
	label: string
}

/** A DMS list of labelled items, each with what the `value` slot draws. */
const ItemListStub = defineComponent(
	(props: { items?: ListedItem[] }, { slots }) =>
		() =>
			h(
				'ul',
				(props.items ?? []).map((item) =>
					h('li', [item.label, slots.value?.({ item, formatted: '' })]),
				),
			),
	{ props: { items: Array } },
)

const STUBS = {
	...FORM_STUBS,
	DmsCheckList: ItemListStub,
	DmsKeyValueList: ItemListStub,
	...Object.fromEntries(
		['DmsActivityItem', 'DmsListRow', 'DmsNoticeBanner', 'UButton'].map(
			(name) => [name, slotStub(name)],
		),
	),
}

/** Everything a screen shows: its text, and what it hands its DMS blocks. */
async function shown(component: Component, props: MountProps): Promise<string> {
	const { host } = mount(component, props, STUBS)
	await flush()
	return host.innerHTML
}

/** Answers the template reads with a template of `status`. */
function answerWith(status: TemplateStatus): void {
	stubApiData().respond(
		mailingReads(
			{
				templateContent: () => detail(status),
				performance: () => null,
				provider: () => ({}),
				send: () => ({ send: SEND, events: [] }),
				sendHtml: () => ({
					html: '',
					subject: 'Hi',
					from: 'hello@acme.com',
					locale: 'en',
					version: 1,
				}),
				versions: () => ({
					versions: [
						{ version: 1, publishedAt: LATE, publishedBy: 'Hugo', changes: [] },
					],
				}),
			},
			() => ({ categories: [] }),
		),
	)
}

beforeEach(() => {
	stubNuxtGlobals()
	stubRegionalFormat(READER_ZONE)
	stubAuthFetch()
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

const SCREENS: Array<[string, Component, MountProps, TemplateStatus]> = [
	['the template drawer', TemplateDrawer, { templateId: 't1' }, 'draft'],
	[
		"the version history's rows",
		VersionHistory,
		{ templateId: 't1', currentVersion: 1, restore: async () => undefined },
		'live',
	],
	['a real send', RealSendModal, { templateId: 't1' }, 'live'],
	['a refused real send', RealSendModal, { templateId: 't1' }, 'draft'],
	['the send drawer', SendDrawer, { rowData: SEND }, 'live'],
	["a send's rendering", RenderingModal, { rowData: SEND }, 'live'],
]

it.each(SCREENS)(
	"dates %s in the reader's time zone, not the browser's",
	async (_name, component, props, status) => {
		answerWith(status)
		const html = await shown(component, props)
		expect(html).toContain('Sep 26')
		expect(html).not.toContain('Sep 27')
	},
)
