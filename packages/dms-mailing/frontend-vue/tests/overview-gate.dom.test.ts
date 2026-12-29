import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, onBeforeUnmount } from 'vue'
import OverviewGate from '../app/components/OverviewGate.vue'
import { stubApiData, type ApiDataStub } from './helpers/api-data'
import { setupFacts as facts } from './helpers/setup-facts'
import {
	flush,
	mount,
	slotStub,
	stubNuxtGlobals,
	type OverlayCall,
} from './helpers/nuxt-globals'
import { ButtonStub } from './helpers/button-stub'
import { EmptyStateStub } from './helpers/empty-state-stub'

let api: ApiDataStub

/**
 * The read the gate makes for its facts.
 */
const SETUP_URL = '/api/mailing/metrics/setup'

const ListRowStub = defineComponent({
	props: { title: { type: String, default: '' } },
	setup:
		(props, { slots }) =>
		() =>
			h('div', { 'data-step': props.title }, [
				slots.leading?.(),
				slots.trailing?.(),
			]),
})

const Dashboard = () => h('div', { 'data-dashboard': '' })

const Gate = () => h(OverviewGate, null, { default: () => h(Dashboard) })

const GLOBALS = {
	DmsCardPanel: slotStub('DmsCardPanel'),
	DmsEmptyState: EmptyStateStub,
	DmsIconWell: slotStub('DmsIconWell'),
	DmsListRow: ListRowStub,
	UButton: ButtonStub,
	UPopover: slotStub('UPopover'),
	USkeleton: slotStub('USkeleton'),
	UIcon: slotStub('UIcon'),
}

beforeEach(() => {
	stubNuxtGlobals()
	vi.stubGlobal('onBeforeUnmount', onBeforeUnmount)
	api = stubApiData()
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('OverviewGate', () => {
	it('mounts nothing of the dashboard before the facts are known', () => {
		api.respond(() => new Promise(() => undefined))
		const { host } = mount(Gate, {}, GLOBALS)
		expect(host.querySelector('[data-dashboard]')).toBeNull()
		expect(host.querySelector('[data-stub="USkeleton"]')).not.toBeNull()
	})

	it('says the facts failed to load and retries', async () => {
		api.respond(() => Promise.reject(new Error('500')))
		const { host } = mount(Gate, {}, GLOBALS)
		await flush()
		expect(host.querySelector('[data-dashboard]')).toBeNull()
		expect(api.reads).toEqual([{ url: SETUP_URL, query: {} }])
		api.respond(() => facts())
		host.querySelector<HTMLButtonElement>('[data-empty-state] button')?.click()
		await flush()
		expect(host.querySelector('[data-dashboard]')).not.toBeNull()
	})

	it('holds the dashboard back while nothing can be sent', async () => {
		api.respond(() => facts({ liveTemplateCount: 0 }))
		const { host } = mount(Gate, {}, GLOBALS)
		await flush()
		expect(host.querySelector('[data-dashboard]')).toBeNull()
		expect(host.querySelectorAll('[data-step]')).toHaveLength(4)
	})

	it('lets an unfinished setup be resumed above the dashboard', async () => {
		api.respond(() => facts({ hasTestSend: false }))
		const { host } = mount(Gate, {}, GLOBALS)
		await flush()
		expect(host.querySelector('[data-dashboard]')).not.toBeNull()
		expect(host.querySelector('[data-step]')).toBeNull()
		const resume = [...host.querySelectorAll('button')].find((button) =>
			button.textContent?.includes('dms_mailing.setup.resume'),
		)
		resume?.click()
		await flush()
		expect(host.querySelectorAll('[data-step]')).toHaveLength(4)
		expect(host.querySelector('[data-dashboard]')).not.toBeNull()
	})

	it('opens the new template dialog from the setup step and refreshes once created', async () => {
		const calls: OverlayCall[] = []
		vi.stubGlobal('useModal', () => ({
			open: (call: OverlayCall) => {
				calls.push(call)
				return {
					result: Promise.resolve(true),
					patch: () => undefined,
					close: () => undefined,
				}
			},
		}))
		api.respond(() => facts({ liveTemplateCount: 0 }))
		const { host } = mount(Gate, {}, GLOBALS)
		await flush()
		const create = [...host.querySelectorAll('button')].find((button) =>
			button.textContent?.includes('create_template'),
		)
		create?.click()
		await flush()
		expect(calls[0]).toMatchObject({
			component: { name: 'MailingNewTemplateModal' },
			size: 'lg',
		})
		expect(api.reads).toHaveLength(2)
	})

	it('offers no resume once every step is done', async () => {
		api.respond(() => facts())
		const { host } = mount(Gate, {}, GLOBALS)
		await flush()
		expect(host.textContent).not.toContain('dms_mailing.setup.resume')
	})
})
