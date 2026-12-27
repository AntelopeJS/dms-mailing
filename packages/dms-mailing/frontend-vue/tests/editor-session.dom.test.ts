import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
	type Mock,
	type MockInstance,
} from 'vitest'
import { defineComponent, h } from 'vue'
import {
	useMailingApi,
	type ChangesResponse,
	type MailingApi,
	type SavedResponse,
} from '../app/composables/useMailingApi'
import type { ReadOnDemand } from '../app/composables/useMailingReads'
import {
	RETRY_BASE_DELAY_MS,
	useEditorSession,
} from '../app/composables/useEditorSession'
import type { EditorSession } from '../app/composables/useEditorSession'
import { useEditorLeaveGuard } from '../app/composables/useEditorShortcuts'
import { createEditorState } from '../app/composables/useTemplateEditor'
import type { EditorState } from '../app/composables/useTemplateEditor'
import type {
	TemplateContentResponse,
	VariableDefinition,
} from '../app/types/mailing'
import { stubAuthFetch } from './helpers/auth-fetch'
import { expectDefined } from './helpers/narrow'
import { flush, mount } from './helpers/nuxt-globals'
import type { Mounted } from './helpers/nuxt-globals'

const CONFLICT = {
	statusCode: 409,
	data: { message: '$dms_mailing.errors.draft_conflict' },
}
/** How long the server takes to write a draft. */
const WRITE_MS = 100
const SERVER_ERROR = { statusCode: 500, data: 'boom' }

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
	hasDraft: false,
	version: 2,
	revision: 3,
	changes: [],
	variables: [],
	detectedVariables: [],
	testData: {},
	fallbackLocale: 'en',
	blockOnMissingVariables: false,
	categories: [],
	sender: { name: '', email: '', replyTo: '' },
}

interface Harness {
	editor: EditorState
	session: EditorSession
	saveContent: MockInstance<MailingApi['saveContent']>
	saveDetails: MockInstance<MailingApi['saveTemplateDetails']>
	readChanges: Mock<ReadOnDemand<ChangesResponse>>
	errors: unknown[]
	guardDirty: () => boolean
	mounted: Mounted
}

function setup(): Harness {
	stubAuthFetch().respond(() => ({}))
	const api = useMailingApi()
	const saveContent = vi.spyOn(api, 'saveContent')
	const saveDetails = vi.spyOn(api, 'saveTemplateDetails')
	const readChanges = vi.fn<ReadOnDemand<ChangesResponse>>()
	const errors: unknown[] = []
	let guardDirty = () => false
	vi.stubGlobal('useUnsavedChanges', (options: { dirty: () => boolean }) => {
		guardDirty = options.dirty
	})
	let created: { editor: EditorState; session: EditorSession } | undefined
	const Host = defineComponent({
		setup() {
			const editor = createEditorState(LOADED.content, 'en', ['en'])
			const session = useEditorSession({
				editor,
				api,
				reads: {
					changes: readChanges,
					performance: () => Promise.reject(new Error('no performance read')),
				},
				templateId: 't1',
				loaded: LOADED,
				onError: (error) => errors.push(error),
			})
			useEditorLeaveGuard(session)
			created = { editor, session }
			return () => h('div')
		},
	})
	const mounted = mount(Host, {})
	const { editor, session } = expectDefined(created, 'the mounted session')
	return {
		editor,
		session,
		saveContent,
		saveDetails,
		readChanges,
		errors,
		guardDirty: () => guardDirty(),
		mounted,
	}
}

const saved = (revision: number): SavedResponse => ({
	saved: true,
	revision,
	detectedVariables: [],
	changes: [{ locale: 'en', kind: 'subject' }],
})

describe('editor session autosave', () => {
	let harness: Harness

	beforeEach(() => {
		harness = setup()
	})
	afterEach(() => {
		harness.mounted.unmount()
		vi.useRealTimers()
	})

	it('carries the revision it saw and keeps the one the server answers', async () => {
		harness.saveContent.mockResolvedValue(saved(4))
		harness.editor.updateLocale({ subject: 'Hello' })
		expect(await harness.session.save()).toBe(true)
		expect(harness.saveContent).toHaveBeenCalledWith(
			't1',
			expect.objectContaining({ revision: 3 }),
		)
		expect(harness.session.state.revision).toBe(4)
		expect(harness.session.state.saveStatus).toBe('idle')
	})

	it('saves the variable declarations with the draft content', async () => {
		harness.saveContent.mockResolvedValue(saved(4))
		const declared: VariableDefinition = {
			path: 'order.id',
			type: 'string',
			required: true,
		}
		harness.editor.setVariables([declared])
		expect(await harness.session.save()).toBe(true)
		expect(harness.saveContent).toHaveBeenCalledWith(
			't1',
			expect.objectContaining({
				content: LOADED.content,
				variables: [declared],
				revision: 3,
			}),
		)
	})

	it('stops writing once the draft was saved elsewhere', async () => {
		harness.saveContent.mockRejectedValue(CONFLICT)
		harness.editor.updateLocale({ subject: 'Mine' })
		expect(await harness.session.save()).toBe(false)
		expect(harness.session.state.saveStatus).toBe('conflict')
		expect(harness.session.notice?.kind).toBe('conflict')
		expect(harness.errors).toEqual(['$dms_mailing.errors.draft_conflict'])
		harness.editor.updateLocale({ subject: 'Mine again' })
		expect(await harness.session.save()).toBe(false)
		expect(harness.saveContent).toHaveBeenCalledTimes(1)
		expect(harness.guardDirty()).toBe(true)
	})

	it('overwrites the other draft with the latest revision', async () => {
		harness.saveContent.mockRejectedValueOnce(CONFLICT)
		harness.editor.updateLocale({ subject: 'Mine' })
		await harness.session.save()
		harness.readChanges.mockResolvedValue({
			version: 2,
			revision: 9,
			changes: [],
		})
		harness.saveContent.mockResolvedValue(saved(10))
		expect(await harness.session.overwrite()).toBe(true)
		expect(harness.saveContent).toHaveBeenLastCalledWith(
			't1',
			expect.objectContaining({ revision: 9 }),
		)
		expect(harness.session.state.saveStatus).toBe('idle')
	})

	it('tries a failed save again on its own and toasts only once', async () => {
		vi.useFakeTimers()
		harness.saveContent.mockRejectedValueOnce(SERVER_ERROR)
		harness.saveContent.mockResolvedValue(saved(4))
		harness.editor.updateLocale({ subject: 'Hello' })
		expect(await harness.session.save()).toBe(false)
		expect(harness.session.state.saveStatus).toBe('error')
		expect(harness.session.notice?.kind).toBe('save_error')
		expect(harness.guardDirty()).toBe(true)
		await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS)
		await flush()
		expect(harness.saveContent).toHaveBeenCalledTimes(2)
		expect(harness.session.state.saveStatus).toBe('idle')
		expect(harness.errors).toHaveLength(1)
		expect(harness.guardDirty()).toBe(false)
	})

	it('guards unsaved test data', () => {
		harness.session.state.testDataSource = '{"a": 1}'
		expect(harness.guardDirty()).toBe(true)
	})

	it('hands a pending draft to a keepalive request when the page goes away', () => {
		harness.saveContent.mockResolvedValue(saved(4))
		harness.editor.updateLocale({ subject: 'Leaving' })
		window.dispatchEvent(new Event('pagehide'))
		expect(harness.saveContent).toHaveBeenCalledWith(
			't1',
			expect.objectContaining({ keepalive: true, revision: 3 }),
		)
	})

	it('asks the browser before unloading a draft not written yet', () => {
		harness.editor.updateLocale({ subject: 'Pending' })
		const event = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(event)
		expect(event.defaultPrevented).toBe(true)
	})
})

describe('editor session details', () => {
	let harness: Harness

	beforeEach(() => {
		harness = setup()
	})
	afterEach(() => harness.mounted.unmount())

	it('keeps a rename still on its way when the category changes', async () => {
		const bodies: unknown[] = []
		const answers: Array<() => void> = []
		harness.saveDetails.mockImplementation((_id, details) => {
			bodies.push(details)
			return new Promise((resolve) => answers.push(() => resolve(undefined)))
		})
		const renamed = harness.session.saveDetails({ name: 'Hello' })
		const moved = harness.session.saveDetails({ category: 'marketing' })
		await flush()
		answers.shift()?.()
		await renamed
		await flush()
		answers.shift()?.()
		await moved
		expect(bodies.at(-1)).toMatchObject({
			name: 'Hello',
			category: 'marketing',
		})
		expect(harness.session.state.template).toMatchObject({
			name: 'Hello',
			category: 'marketing',
		})
	})
})

describe('editor session writes that overlap', () => {
	let harness: Harness

	beforeEach(() => {
		vi.useFakeTimers()
		harness = setup()
	})
	afterEach(() => {
		harness.mounted.unmount()
		vi.useRealTimers()
	})

	it('writes one revision at a time when saves wait for the same one: a conflict with itself fails it', async () => {
		let stored = 3
		harness.saveContent.mockImplementation(async (_id, { revision }) => {
			await new Promise((resolve) => setTimeout(resolve, WRITE_MS))
			if (revision !== stored) throw new Error(`stale revision ${revision}`)
			stored += 1
			return saved(stored)
		})
		harness.editor.updateLocale({ subject: 'A' })
		const saves = [harness.session.save()]
		harness.editor.updateLocale({ subject: 'AB' })
		saves.push(harness.session.save(), harness.session.save())
		await vi.runAllTimersAsync()
		expect(await Promise.all(saves)).toEqual([true, true, true])
		expect(harness.saveContent).toHaveBeenCalledTimes(2)
		expect(harness.errors).toEqual([])
	})

	it('says why an overwrite did nothing', async () => {
		harness.readChanges.mockRejectedValue(SERVER_ERROR)
		expect(await harness.session.overwrite()).toBe(false)
		expect(harness.errors).toEqual([SERVER_ERROR])
	})

	it('still guards the test data typed while the previous one was saved', async () => {
		harness.session.state.testDataSource = '{"a": 1}'
		const saving = harness.session.saveTestData()
		harness.session.state.testDataSource = '{"a": 1, "b": 2}'
		await saving
		expect(harness.guardDirty()).toBe(true)
	})
})
