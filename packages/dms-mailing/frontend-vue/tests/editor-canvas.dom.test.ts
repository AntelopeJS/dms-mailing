import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import EditorCanvas from '../app/components/editor/EditorCanvas.vue'
import { useEditorActions } from '../app/composables/useEditorActions'
import { provideEditorContext } from '../app/composables/useEditorContext'
import { useEditorSession } from '../app/composables/useEditorSession'
import { useMailingApi } from '../app/composables/useMailingApi'
import { useEditorReads } from '../app/composables/useMailingReads'
import { createEditorState } from '../app/composables/useTemplateEditor'
import type {
	TemplateContent,
	TemplateContentResponse,
} from '../app/types/mailing'
import design from './fixtures/dms-design'
import { stubApiData } from './helpers/api-data'
import { stubAuthFetch } from './helpers/auth-fetch'
import { emailFontFamily } from '#dms-layout/app/emails/components/index'
import { mount, slotStub, stubNuxtGlobals } from './helpers/nuxt-globals'
import type { Mounted } from './helpers/nuxt-globals'

const CLIENT_BASE_URL = 'https://dms.acme.com'
const DEFAULT_PNG = 'https://cdn.acme.com/logo.png'
const EMAIL_PNG = 'https://cdn.acme.com/email-logo.png'
const DARK_PNG = 'https://cdn.acme.com/email-logo-dark.png'

const CONTENT: TemplateContent = {
	locales: { en: { subject: 'Hi', preheader: '', blocks: [] } },
}

const LOADED: TemplateContentResponse = {
	template: {
		_id: 't1',
		slug: 'welcome',
		name: 'Welcome',
		status: 'draft',
		updatedAt: '2026-10-01T10:00:00Z',
		updatedBy: 'camille',
		attention: '',
	},
	content: CONTENT,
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

interface LogoBranding {
	default?: { light?: string }
	email?: { light?: string; dark?: string }
}

/** The canvas inside an editor built as the workspace builds it. */
const CanvasInEditor = defineComponent({
	setup() {
		const editor = createEditorState(CONTENT, 'en', ['en'])
		const api = useMailingApi()
		const reads = useEditorReads('t1')
		const deps = { editor, api, reads, templateId: 't1', onError: () => {} }
		const session = useEditorSession({ ...deps, loaded: LOADED })
		const actions = useEditorActions({
			...deps,
			session,
			reload: async () => {},
		})
		provideEditorContext({ editor, session, actions, api, templateId: 't1' })
		return () => h(EditorCanvas)
	},
})

let mounted: Mounted | null = null

/** The canvas in a design system whose branding holds `logo`. */
function mountCanvas(logo: LogoBranding): Mounted {
	vi.stubGlobal('useDmsAppConfig', () => ({ branding: { logo } }))
	return mount(
		CanvasInEditor,
		{},
		{
			UAlert: slotStub('UAlert'),
			MailingEditorEnvelope: slotStub('MailingEditorEnvelope'),
			MailingEditorMissingLocale: slotStub('MailingEditorMissingLocale'),
			MailingEditorBlockList: slotStub('MailingEditorBlockList'),
		},
	)
}

beforeEach(() => {
	stubNuxtGlobals()
	stubApiData()
	stubAuthFetch()
	vi.stubGlobal('useDmsRuntimeConfig', () => ({
		public: { dms: { clientBaseUrl: CLIENT_BASE_URL } },
	}))
})

afterEach(() => {
	design.preview = false
	mounted?.unmount()
	mounted = null
	vi.unstubAllGlobals()
})

describe('editor canvas logo', () => {
	it('draws no logo above the blocks, whatever the design system holds: a canvas that still injects the design logo fails it', () => {
		mounted = mountCanvas({
			default: { light: DEFAULT_PNG },
			email: { light: EMAIL_PNG, dark: DARK_PNG },
		})
		expect(mounted.host.querySelectorAll('img')).toHaveLength(0)
	})
})

describe('editor canvas paper', () => {
	it("sets headings in the sent e-mail's font: the dashboard heading font fails it", () => {
		mounted = mountCanvas({})
		const paper = mounted.host.querySelector<HTMLElement>(
			'main [style*="font-family"]',
		)
		expect(paper?.style.fontFamily).not.toBe('')
		expect(paper?.style.getPropertyValue('--font-heading')).toBe(
			emailFontFamily,
		)
	})
})
