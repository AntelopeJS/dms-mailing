import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import VersionHistory from '../app/components/VersionHistory.vue'
import {
	mailingReads,
	stubApiData,
	stubRegionalFormat,
} from './helpers/api-data'
import { ButtonStub } from './helpers/button-stub'
import {
	flush,
	mount,
	slotStub,
	stubNuxtGlobals,
	type NuxtStubs,
} from './helpers/nuxt-globals'

const ListRowStub = defineComponent(
	(props: { meta?: string[]; current?: boolean }, { slots }) =>
		() =>
			h(
				'div',
				{
					'data-version-row': '',
					'data-meta': (props.meta ?? []).join(' | '),
					'data-current': String(Boolean(props.current)),
				},
				[slots.leading?.(), slots.default?.(), slots.trailing?.()],
			),
	{ props: { meta: Array, current: Boolean } },
)

const GLOBALS = {
	DmsListRow: ListRowStub,
	DmsStatusPill: slotStub('DmsStatusPill'),
	UTooltip: slotStub('UTooltip'),
	UButton: ButtonStub,
	USkeleton: slotStub('USkeleton'),
}

let stubs: NuxtStubs

beforeEach(() => {
	stubs = stubNuxtGlobals()
	stubRegionalFormat('UTC')
	stubApiData().respond(
		mailingReads({
			versions: () => ({
				versions: [
					{
						version: 2,
						publishedAt: '2026-10-07T15:04:00Z',
						publishedBy: 'Hugo',
						locales: 'en',
						changes: [],
						variables: [],
					},
					{
						version: 1,
						publishedAt: '2026-10-06T08:00:00Z',
						publishedBy: '',
						locales: 'en',
						changes: [],
						variables: [],
					},
				],
			}),
		}),
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('VersionHistory', () => {
	it('mounts without optional status or locale and uses the same date and publisher in rows and preview', async () => {
		const { host, unmount } = mount(
			VersionHistory,
			{ templateId: 't1', currentVersion: 2, restore: async () => undefined },
			GLOBALS,
		)
		await flush()
		const rows = [...host.querySelectorAll('[data-version-row]')]
		expect(rows).toHaveLength(2)
		expect(rows[0]?.getAttribute('data-current')).toBe('false')
		const firstMeta = rows[0]?.getAttribute('data-meta') ?? ''
		expect(firstMeta).toContain('Hugo')
		expect(firstMeta).toContain('15:04')
		const secondMeta = rows[1]?.getAttribute('data-meta') ?? ''
		expect(secondMeta).toContain('08:00')
		expect(secondMeta).not.toContain(' | ')

		const previewButtons = [
			...host.querySelectorAll<HTMLButtonElement>(
				'button[aria-label="dms_mailing.history.preview"]',
			),
		]
		previewButtons[0]?.click()
		await flush()
		expect(stubs.modalCalls[0]).toMatchObject({
			title: 'dms_mailing.history.preview_title version=2',
			description: firstMeta.replace(' | ', ' · '),
		})
		previewButtons[1]?.click()
		await flush()
		expect(stubs.modalCalls[1]).toMatchObject({
			title: 'dms_mailing.history.preview_title version=1',
			description: secondMeta,
		})
		unmount()
	})
})
