import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import EditorLifecycle from '../app/components/editor/EditorLifecycle.vue'
import EditorPalette from '../app/components/editor/EditorPalette.vue'
import EditorTitle from '../app/components/editor/EditorTitle.vue'
import EditorTokenField from '../app/components/editor/EditorTokenField.vue'
import EditorVariableForm from '../app/components/editor/EditorVariableForm.vue'
import EditorVariableRow from '../app/components/editor/EditorVariableRow.vue'
import EditorVariablesPane from '../app/components/editor/EditorVariablesPane.vue'
import EditorWorkspace from '../app/components/editor/EditorWorkspace.vue'
import TemplateEditor from '../app/components/TemplateEditor.vue'
import {
	useEditorContext,
	type EditorContext,
} from '../app/composables/useEditorContext'
import type { TemplateContentResponse } from '../app/types/mailing'
import { mailingReads, stubApiData } from './helpers/api-data'
import { stubAuthFetch } from './helpers/auth-fetch'
import { inputAt, submitForm } from './helpers/dom'
import { EDITED_TEMPLATE, mountInEditor } from './helpers/editor-host'
import { expectDefined, query, queryAll } from './helpers/narrow'
import {
	FORM_STUBS,
	flush,
	mount,
	slotStub,
	stubNuxtGlobals,
	type Mounted,
	type NuxtStubs,
} from './helpers/nuxt-globals'

const CHANGES = {
	version: EDITED_TEMPLATE.version,
	revision: EDITED_TEMPLATE.revision,
	changes: EDITED_TEMPLATE.changes,
}

let stubs: NuxtStubs
let mounted: Mounted | undefined

beforeEach(() => {
	stubs = stubNuxtGlobals()
	stubApiData().respond(
		mailingReads({
			changes: () => CHANGES,
			templateContent: () => EDITED_TEMPLATE,
		}),
	)
	stubAuthFetch().respond(() => ({ status: 'live', version: 3, changes: [] }))
})

afterEach(() => {
	mounted?.unmount()
	mounted = undefined
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

const press = (target: EventTarget, key: string, ctrlKey = false) =>
	target.dispatchEvent(
		new KeyboardEvent('keydown', {
			key,
			ctrlKey,
			bubbles: true,
			cancelable: true,
		}),
	)

/** `UTextarea`: a native textarea, exposed as the real one exposes it. */
const TextareaStub = defineComponent({
	props: { modelValue: { type: String, default: '' } },
	setup(props, { expose }) {
		const textareaRef = ref<HTMLTextAreaElement | null>(null)
		expose({ textareaRef })
		return () => h('textarea', { ref: textareaRef, value: props.modelValue })
	},
})

/** An open list or menu, as the DMS draws one over the page. */
function openOverlay(role: string): HTMLElement {
	const overlay = document.createElement('div')
	overlay.setAttribute('role', role)
	overlay.dataset.state = 'open'
	document.body.appendChild(overlay)
	return overlay
}

describe('the variables pane', () => {
	it('edits the variable clicked last, not the one whose form was open', async () => {
		const loaded: TemplateContentResponse = {
			...EDITED_TEMPLATE,
			variables: [
				{ path: 'customer.name', type: 'string', required: true },
				{ path: 'order.total', type: 'money', required: true },
			],
		}
		const view = mountInEditor(EditorVariablesPane, loaded, {
			...FORM_STUBS,
			MailingEditorVariableRow: EditorVariableRow,
			MailingEditorVariableForm: EditorVariableForm,
		})
		mounted = view
		const editButtons = queryAll(
			view.host,
			'[aria-label="dms_mailing.editor.variables.edit"]',
			HTMLElement,
		)
		editButtons.at(0)?.click()
		await flush()
		editButtons.at(1)?.click()
		await flush()
		expect(inputAt(view.host, 0).value).toBe('order.total')
		submitForm(view.host)
		await flush()
		expect(view.editor.variables).toEqual(
			expect.arrayContaining(loaded.variables),
		)
	})
})

describe('the editor shortcuts', () => {
	it.each(['listbox', 'menu'])('leave the keys to an open %s', (role) => {
		const view = mountInEditor(slotStub('Pane'))
		mounted = view
		press(openOverlay(role), 'Escape')
		press(document.body, 't')
		expect(stubs.navigations).toEqual([])
		expect(stubs.modalCalls).toEqual([])
	})

	it('open one publish review when pressed twice', async () => {
		mounted = mountInEditor(slotStub('Pane'))
		press(document.body, 'Enter', true)
		press(document.body, 'Enter', true)
		await flush()
		expect(stubs.modalCalls).toHaveLength(1)
	})

	it('publish from a one-line field and from the block search', async () => {
		const Fields = defineComponent(() => () => [
			h(EditorTokenField, { modelValue: 'Hi' }),
			h(EditorPalette),
		])
		const view = mountInEditor(Fields, EDITED_TEMPLATE, {
			...FORM_STUBS,
			UTextarea: TextareaStub,
		})
		mounted = view
		press(query(view.host, 'textarea', HTMLTextAreaElement), 'Enter', true)
		await flush()
		expect(stubs.modalCalls).toHaveLength(1)
		press(inputAt(view.host, 0), 'Enter', true)
		await flush()
		expect(stubs.modalCalls).toHaveLength(2)
		expect(view.editor.current?.blocks).toEqual([])
	})
})

describe('a token field', () => {
	it('completes the token being typed with the variable clicked', async () => {
		const text = ref('Hi {{')
		const Field = defineComponent(
			() => () =>
				h(EditorTokenField, {
					modelValue: text.value,
					'onUpdate:modelValue': (value: string) => (text.value = value),
				}),
		)
		const view = mountInEditor(Field, EDITED_TEMPLATE, {
			UTextarea: TextareaStub,
		})
		mounted = view
		const area = query(view.host, 'textarea', HTMLTextAreaElement)
		area.focus()
		area.setSelectionRange(text.value.length, text.value.length)
		area.dispatchEvent(new Event('focus'))
		view.session.state.activeField?.insert('order.total')
		await flush()
		expect(text.value).toBe('Hi {{order.total}}')
	})
})

describe('the editor reloading', () => {
	it('keeps the test data typed and not saved', async () => {
		vi.stubGlobal('useDmsRoute', () => ({ path: '', query: {} }))
		vi.stubGlobal('preloadDmsComponents', async () => {})
		vi.stubGlobal('isDmsHydrating', () => false)
		vi.stubGlobal('useUnsavedChanges', () => ({}))
		const contexts: EditorContext[] = []
		const Toolbar = defineComponent(() => {
			contexts.push(useEditorContext())
			return () => null
		})
		mounted = mount(
			TemplateEditor,
			{ routeParams: { id: 't1' } },
			{
				MailingEditorWorkspace: EditorWorkspace,
				MailingEditorToolbar: Toolbar,
			},
		)
		await flush()
		const before = expectDefined(contexts.at(0), 'the first editor')
		before.session.state.testDataSource = '{"mine": "unsaved"}'
		await flush()
		await before.actions.reload()
		await flush()
		const { session } = expectDefined(contexts.at(1), 'the reloaded editor')
		expect(session.state.testDataSource).toBe('{"mine": "unsaved"}')
		expect(session.hasUnsavedWork).toBe(true)
	})
})

describe('editor status tones', () => {
	const StatGroupStub = defineComponent(
		(props: { items?: Array<{ detailTone?: string }> }) => () =>
			h('div', {
				'data-lifecycle-tone': props.items?.[0]?.detailTone ?? '',
			}),
		{ props: { items: Array } },
	)
	const StatusPillStub = defineComponent({
		props: { tone: { type: String, default: '' } },
		setup: (props) => () => h('span', { 'data-title-tone': props.tone }),
	})

	it.each([
		['draft' as const, 0, 'neutral'],
		['live' as const, 2, 'success'],
		['draft' as const, 2, 'warning'],
		['archived' as const, 2, 'warning'],
	])(
		'uses tone %s in EditorLifecycle and EditorTitle for %s v%d',
		(status, version, expectedTone) => {
			const loaded: TemplateContentResponse = {
				...EDITED_TEMPLATE,
				version,
				template: { ...EDITED_TEMPLATE.template, status },
			}
			const Both = defineComponent(
				() => () => h('div', [h(EditorLifecycle), h(EditorTitle)]),
			)
			const view = mountInEditor(Both, loaded, {
				DmsStatGroup: StatGroupStub,
				DmsStatusPill: StatusPillStub,
				DmsEyebrowLabel: slotStub('DmsEyebrowLabel'),
				UButton: slotStub('UButton'),
				UTooltip: slotStub('UTooltip'),
			})
			mounted = view
			expect(
				view.host
					.querySelector('[data-lifecycle-tone]')
					?.getAttribute('data-lifecycle-tone'),
			).toBe(expectedTone)
			expect(
				view.host
					.querySelector('[data-title-tone]')
					?.getAttribute('data-title-tone'),
			).toBe(expectedTone)
		},
	)
})
