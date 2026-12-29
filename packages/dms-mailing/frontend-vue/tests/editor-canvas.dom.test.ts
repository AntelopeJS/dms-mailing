import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EditorCanvas from '../app/components/editor/EditorCanvas.vue'
import design from './fixtures/dms-design'
import { stubApiData } from './helpers/api-data'
import { stubAuthFetch } from './helpers/auth-fetch'
import { DRAFT_TEMPLATE, mountInEditor } from './helpers/editor-host'
import { emailFontFamily } from '#dms-layout/app/emails/components/index'
import { slotStub, stubNuxtGlobals } from './helpers/nuxt-globals'
import type { Mounted } from './helpers/nuxt-globals'

const CLIENT_BASE_URL = 'https://dms.acme.com'
const DEFAULT_PNG = 'https://cdn.acme.com/logo.png'
const EMAIL_PNG = 'https://cdn.acme.com/email-logo.png'
const DARK_PNG = 'https://cdn.acme.com/email-logo-dark.png'

interface LogoBranding {
	default?: { light?: string }
	email?: { light?: string; dark?: string }
}

let mounted: Mounted | null = null

/** The canvas in a design system whose branding holds `logo`. */
function mountCanvas(logo: LogoBranding): Mounted {
	vi.stubGlobal('useDmsAppConfig', () => ({ branding: { logo } }))
	return mountInEditor(EditorCanvas, DRAFT_TEMPLATE, {
		UAlert: slotStub('UAlert'),
		MailingEditorEnvelope: slotStub('MailingEditorEnvelope'),
		MailingEditorMissingLocale: slotStub('MailingEditorMissingLocale'),
		MailingEditorBlockList: slotStub('MailingEditorBlockList'),
	})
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
