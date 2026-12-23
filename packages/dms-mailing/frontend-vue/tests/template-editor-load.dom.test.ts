import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import TemplateEditor from '../app/components/TemplateEditor.vue'
import { flush, mount, slotStub, stubNuxtGlobals } from './helpers/nuxt-globals'

const answer = (revision: number) => ({
	template: { _id: 't1', name: 'Welcome' },
	content: { locales: {} },
	revision,
})

/** The workspace reduced to the draft revision it opens on. */
const WorkspaceStub = defineComponent({
	props: { loaded: { type: Object, required: true } },
	setup: (props) => () => h('output', String(props.loaded.revision)),
})

/** A read that already holds revision 1, while the backend is at revision 2. */
function stubHeldRead(isHydrating: boolean) {
	const data = ref(answer(1))
	const execute = vi.fn(async () => {
		data.value = answer(2)
	})
	vi.stubGlobal('useApiData', () => ({ data, error: ref(null), execute }))
	vi.stubGlobal('isDmsHydrating', () => isHydrating)
	return execute
}

const mountEditor = () =>
	mount(
		TemplateEditor,
		{ routeParams: { id: 't1' } },
		{
			MailingEditorLoading: slotStub('MailingEditorLoading'),
			MailingEditorWorkspace: WorkspaceStub,
		},
	)

const shownRevision = (host: HTMLElement) =>
	host.querySelector('output')?.textContent

beforeEach(() => {
	stubNuxtGlobals()
	vi.stubGlobal('useDmsRoute', () => ({ path: '', query: {} }))
	vi.stubGlobal('preloadDmsComponents', async () => {})
})

afterEach(() => vi.unstubAllGlobals())

describe('opening the template editor', () => {
	it('never opens a draft on what an earlier visit read', async () => {
		stubHeldRead(false)
		const { host, unmount } = mountEditor()
		try {
			expect(shownRevision(host)).toBeUndefined()
			await flush()
			expect(shownRevision(host)).toBe('2')
		} finally {
			unmount()
		}
	})

	it('hydrates the draft the server rendered, without reading it again', async () => {
		const execute = stubHeldRead(true)
		const { host, unmount } = mountEditor()
		try {
			expect(shownRevision(host)).toBe('1')
			await flush()
			expect(shownRevision(host)).toBe('1')
			expect(execute).not.toHaveBeenCalled()
		} finally {
			unmount()
		}
	})
})
