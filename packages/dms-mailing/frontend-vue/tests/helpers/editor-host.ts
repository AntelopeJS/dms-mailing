import { defineComponent, h, type Component } from 'vue'
import {
	useEditorActions,
	type EditorActions,
} from '../../app/composables/useEditorActions'
import { provideEditorContext } from '../../app/composables/useEditorContext'
import {
	useEditorSession,
	type EditorSession,
} from '../../app/composables/useEditorSession'
import { useEditorShortcuts } from '../../app/composables/useEditorShortcuts'
import { useMailingApi } from '../../app/composables/useMailingApi'
import { useEditorReads } from '../../app/composables/useMailingReads'
import {
	createEditorState,
	type EditorState,
} from '../../app/composables/useTemplateEditor'
import type {
	TemplateContent,
	TemplateContentResponse,
} from '../../app/types/mailing'
import { expectDefined } from './narrow'
import { mount, type Mounted } from './nuxt-globals'

/** Empty English draft content shared by editor DOM tests. */
export const DRAFT_CONTENT: TemplateContent = {
	locales: { en: { subject: 'Hi', preheader: '', blocks: [] } },
}

/** What the server answers of a never-published draft template. */
export const DRAFT_TEMPLATE: TemplateContentResponse = {
	template: {
		_id: 't1',
		slug: 'welcome',
		name: 'Welcome',
		status: 'draft',
		updatedAt: '2026-10-01T10:00:00Z',
		updatedBy: 'camille',
		attention: '',
	},
	content: DRAFT_CONTENT,
	publishedContent: null,
	hasDraft: true,
	version: 0,
	revision: 1,
	changes: [],
	variables: [],
	detectedVariables: [],
	testData: {},
	fallbackLocale: 'en',
	blockOnMissingVariables: false,
	categories: [],
	sender: { name: '', email: '', replyTo: '' },
}

/** What the server answers of a live template with a draft change. */
export const EDITED_TEMPLATE: TemplateContentResponse = {
	...DRAFT_TEMPLATE,
	template: { ...DRAFT_TEMPLATE.template, status: 'live' },
	version: 2,
	revision: 3,
	changes: [{ locale: 'en', kind: 'subject' }],
}

interface MountedEditor extends Mounted {
	editor: EditorState
	session: EditorSession
	actions: EditorActions
}

/** Mounts `pane` inside an editor wired as the workspace wires it, shortcuts included. */
export function mountInEditor(
	pane: Component,
	loaded: TemplateContentResponse = EDITED_TEMPLATE,
	globals: Record<string, Component> = {},
): MountedEditor {
	let created: Omit<MountedEditor, keyof Mounted> | undefined
	const Host = defineComponent({
		setup() {
			const editor = createEditorState(
				loaded.content,
				'en',
				['en'],
				Date.now,
				loaded.variables,
			)
			const deps = {
				editor,
				api: useMailingApi(),
				reads: useEditorReads('t1'),
				templateId: 't1',
				onError: () => {},
			}
			const session = useEditorSession({ ...deps, loaded })
			const actions = useEditorActions({
				...deps,
				session,
				reload: async () => {},
			})
			provideEditorContext({ ...deps, session, actions })
			useEditorShortcuts(editor, actions, session)
			created = { editor, session, actions }
			return () => h(pane)
		},
	})
	const mounted = mount(Host, {}, globals)
	return { ...mounted, ...expectDefined(created, 'the mounted editor') }
}
