import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive } from 'vue'
import EditorInsertPoint from '../app/components/editor/EditorInsertPoint.vue'
import { useEditorActions } from '../app/composables/useEditorActions'
import { provideEditorContext } from '../app/composables/useEditorContext'
import { useEditorSession } from '../app/composables/useEditorSession'
import { useMailingApi } from '../app/composables/useMailingApi'
import { useEditorReads } from '../app/composables/useMailingReads'
import { createEditorState } from '../app/composables/useTemplateEditor'
import type { Block } from '../app/types/mailing'
import { stubApiData } from './helpers/api-data'
import { stubAuthFetch } from './helpers/auth-fetch'
import { DRAFT_TEMPLATE } from './helpers/editor-host'
import { query } from './helpers/narrow'
import { flush, mount, stubNuxtGlobals } from './helpers/nuxt-globals'

const ButtonStub = defineComponent({
	setup:
		(_, { slots }) =>
		() =>
			h('button', slots.default?.()),
})

const PopoverStub = defineComponent({
	props: { open: Boolean },
	setup:
		(props, { slots }) =>
		() =>
			h('div', [slots.default?.(), props.open ? slots.content?.() : null]),
})

const PickerStub = defineComponent({
	emits: ['pick'],
	setup:
		(_, { emit }) =>
		() =>
			h('button', { 'data-pick': '', onClick: () => emit('pick', 'divider') }),
})

function mountPoint(list: Block[], index: number) {
	const point = defineComponent({
		setup() {
			const editor = createEditorState(DRAFT_TEMPLATE.content, 'en', ['en'])
			const api = useMailingApi()
			const reads = useEditorReads('t1')
			const deps = { editor, api, reads, templateId: 't1', onError: () => {} }
			const session = useEditorSession({ ...deps, loaded: DRAFT_TEMPLATE })
			const actions = useEditorActions({
				...deps,
				session,
				reload: async () => {},
			})
			provideEditorContext({ editor, session, actions, api, templateId: 't1' })
			return () => h(EditorInsertPoint, { list, index })
		},
	})
	return mount(
		point,
		{},
		{
			DmsRowButton: ButtonStub,
			UPopover: PopoverStub,
			MailingEditorBlockPicker: PickerStub,
		},
	)
}

beforeEach(() => {
	stubNuxtGlobals()
	stubApiData()
	stubAuthFetch()
})

afterEach(() => vi.unstubAllGlobals())

describe('editor insertion point', () => {
	it('opens the picker on the first click and inserts the pick at its place', async () => {
		const list = reactive<Block[]>([
			{ id: 'first', type: 'divider', visibleIf: null },
			{ id: 'last', type: 'divider', visibleIf: null },
		])
		const { host, unmount } = mountPoint(list, 1)
		try {
			expect(host.querySelector('[data-pick]')).toBeNull()
			query(host, 'button', HTMLButtonElement).click()
			await flush()
			query(host, '[data-pick]', HTMLButtonElement).click()
			await flush()
			expect(list.map((block) => block.id)).toEqual([
				'first',
				expect.any(String),
				'last',
			])
			expect(host.querySelector('[data-pick]')).toBeNull()
		} finally {
			unmount()
		}
	})
})
