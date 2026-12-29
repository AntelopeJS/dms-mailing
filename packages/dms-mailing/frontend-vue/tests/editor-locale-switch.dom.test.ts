import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import EditorLocaleSwitch from '../app/components/editor/EditorLocaleSwitch.vue'
import { useEditorActions } from '../app/composables/useEditorActions'
import { provideEditorContext } from '../app/composables/useEditorContext'
import { useEditorSession } from '../app/composables/useEditorSession'
import { useMailingApi } from '../app/composables/useMailingApi'
import { useEditorReads } from '../app/composables/useMailingReads'
import {
	createEditorState,
	type EditorState,
} from '../app/composables/useTemplateEditor'
import { stubApiData } from './helpers/api-data'
import { stubAuthFetch } from './helpers/auth-fetch'
import { DRAFT_CONTENT, DRAFT_TEMPLATE } from './helpers/editor-host'
import { expectDefined, queryAll } from './helpers/narrow'
import { mount, stubNuxtGlobals } from './helpers/nuxt-globals'
import type { Mounted } from './helpers/nuxt-globals'
import { SegmentedControlStub } from './helpers/segmented-control-stub'

const WORKSPACE_LOCALES = ['en', 'fr']

let mounted: Mounted | null = null
let editor: EditorState | null = null

/** The locale switch inside an editor built as the workspace builds it. */
const SwitchInEditor = defineComponent({
	setup() {
		const state = createEditorState(DRAFT_CONTENT, 'en', WORKSPACE_LOCALES)
		editor = state
		const api = useMailingApi()
		const reads = useEditorReads('t1')
		const deps = {
			editor: state,
			api,
			reads,
			templateId: 't1',
			onError: () => {},
		}
		const session = useEditorSession({ ...deps, loaded: DRAFT_TEMPLATE })
		const actions = useEditorActions({
			...deps,
			session,
			reload: async () => {},
		})
		provideEditorContext({
			editor: state,
			session,
			actions,
			api,
			templateId: 't1',
		})
		return () => h(EditorLocaleSwitch)
	},
})

function segments(host: HTMLElement): HTMLElement[] {
	return queryAll(host, '[role="radio"]', HTMLElement)
}

beforeEach(() => {
	stubNuxtGlobals()
	stubApiData()
	stubAuthFetch()
	mounted = mount(
		SwitchInEditor,
		{},
		{ DmsSegmentedControl: SegmentedControlStub },
	)
})

afterEach(() => {
	mounted?.unmount()
	mounted = null
	editor = null
	vi.unstubAllGlobals()
})

describe('EditorLocaleSwitch', () => {
	it('shows a segment per workspace locale, with a filled dot for a translated one and a ring and the fallback for a missing one', () => {
		const [english, french] = segments(expectDefined(mounted).host)
		expect(segments(expectDefined(mounted).host)).toHaveLength(2)
		expect(english?.textContent?.trim()).toBe('EN')
		expect(english?.getAttribute('aria-checked')).toBe('true')
		expect(english?.querySelector('span')?.className).toContain('bg-success')
		expect(english?.getAttribute('aria-label')).toBe('EN')
		expect(french?.textContent?.trim()).toBe('FR')
		const frenchDot = french?.querySelector('span')
		expect(frenchDot?.className).toContain('ring-warning')
		expect(frenchDot?.getAttribute('title')).toBe(
			'dms_mailing.editor.toolbar.locale_missing fallback=EN',
		)
		expect(french?.getAttribute('aria-label')).toBe(
			'FR · dms_mailing.editor.toolbar.locale_missing fallback=EN',
		)
	})

	it('switches the editor to the locale picked', async () => {
		const french = expectDefined(segments(expectDefined(mounted).host)[1])
		french.click()
		await nextTick()
		expect(expectDefined(editor).locale).toBe('fr')
		expect(french.getAttribute('aria-checked')).toBe('true')
	})
})
