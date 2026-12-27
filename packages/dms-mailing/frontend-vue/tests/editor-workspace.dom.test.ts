import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import EditorWorkspace from '../app/components/editor/EditorWorkspace.vue'
import {
	useEditorContext,
	type EditorContext,
} from '../app/composables/useEditorContext'
import type { TemplateContentResponse } from '../app/types/mailing'
import type { ApiReply } from './helpers/answer'
import { stubApiData } from './helpers/api-data'
import { stubAuthFetch, type AuthFetchStub } from './helpers/auth-fetch'
import { expectDefined } from './helpers/narrow'
import {
	flush,
	mount,
	stubNuxtGlobals,
	type ConfirmCall,
	type Mounted,
} from './helpers/nuxt-globals'

const CONFLICT = {
	statusCode: 409,
	data: { message: '$dms_mailing.errors.draft_conflict' },
}

const LOADED: TemplateContentResponse = {
	template: {
		_id: 't1',
		slug: 'welcome',
		name: 'Welcome',
		status: 'live',
		updatedAt: '2026-10-01T10:00:00Z',
		updatedBy: 'camille',
		attention: '',
	},
	content: { locales: { en: { subject: 'Hi', preheader: '', blocks: [] } } },
	publishedContent: null,
	hasDraft: true,
	version: 2,
	revision: 3,
	changes: [{ locale: 'en', kind: 'subject' }],
	variables: [],
	detectedVariables: [],
	testData: {},
	fallbackLocale: 'en',
	blockOnMissingVariables: false,
	categories: [],
	sender: { name: '', email: '', replyTo: '' },
}

describe('EditorWorkspace while the draft is replaced', () => {
	let context: EditorContext
	let mounted: Mounted
	let fetch: AuthFetchStub
	const reload = vi.fn(async () => {})

	const Toolbar = defineComponent({
		setup() {
			context = useEditorContext()
			return () => h('div')
		},
	})

	beforeEach(() => {
		stubNuxtGlobals()
		vi.stubGlobal('useUnsavedChanges', () => ({}))
		vi.stubGlobal('useModal', () => ({
			open: () => ({ result: Promise.resolve('publish') }),
		}))
		vi.stubGlobal('useConfirm', () => ({
			confirm: async ({ onConfirm }: ConfirmCall) => {
				await onConfirm?.()
				return true
			},
		}))
		stubApiData().respond(() => ({
			version: 2,
			revision: 3,
			changes: LOADED.changes,
		}))
		fetch = stubAuthFetch()
		reload.mockClear()
		mounted = mount(
			EditorWorkspace,
			{ loaded: LOADED, templateId: 't1', reload },
			{ MailingEditorToolbar: Toolbar },
		)
	})
	afterEach(() => {
		mounted.unmount()
		vi.unstubAllGlobals()
	})

	const isInert = () =>
		expectDefined(mounted.host.firstElementChild).hasAttribute('inert')

	function holdWrite(): (reply: () => ApiReply) => void {
		let answer: (reply: () => ApiReply) => void = () => {}
		const held = new Promise<() => ApiReply>((resolve) => (answer = resolve))
		fetch.respond(async () => (await held)())
		return answer
	}

	it('takes no edit while a version is restored, and is free again when that fails', async () => {
		const answer = holdWrite()
		const restored = context.actions.restoreVersion(1)
		await flush()
		expect(isInert()).toBe(true)
		context.editor.updateLocale({ subject: 'Typed before' })
		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }),
		)
		expect(context.editor.content.locales.en?.subject).toBe('Typed before')
		answer(() => Promise.reject({ statusCode: 500, data: 'boom' }))
		await restored
		await flush()
		expect(isInert()).toBe(false)
	})

	it('takes no edit while a publish runs', async () => {
		const answer = holdWrite()
		const published = context.actions.publish()
		await vi.waitFor(() => expect(fetch.calls).toHaveLength(1))
		await flush()
		expect(isInert()).toBe(true)
		answer(() => ({ status: 'live', version: 3, changes: [] }))
		await published
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('discards the draft it shows, and marks a conflict when another was saved since', async () => {
		fetch.respond(() => Promise.reject(CONFLICT))
		await context.actions.discard()
		expect(fetch.calls[0]?.body).toEqual({ revision: 3 })
		expect(context.session.state.saveStatus).toBe('conflict')
		expect(reload).not.toHaveBeenCalled()
	})
})
