import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BlockLogo from '../app/components/blocks/BlockLogo.vue'
import type { LogoBlock } from '../app/types/mailing'
import design from './fixtures/dms-design'
import { elementAs } from './helpers/narrow'
import { mount, slotStub, stubNuxtGlobals } from './helpers/nuxt-globals'
import type { Mounted } from './helpers/nuxt-globals'

const CLIENT_BASE_URL = 'https://dms.acme.com'
const LOCAL_BASE_URL = 'http://127.0.0.1:3457'
const SVG = '/logo.svg'
const DEFAULT_PNG = 'https://cdn.acme.com/logo.png'
const EMAIL_PNG = 'https://cdn.acme.com/email-logo.png'
const EMAIL_DARK_PNG = 'https://cdn.acme.com/email-logo-dark.png'
const MISSING = 'dms_mailing.editor.logo.missing'

interface Modes {
	light?: string
	dark?: string
}

interface Branding {
	default?: Modes
	collapsed?: Modes
	email?: Modes
}

const logo = (fields: Partial<LogoBlock> = {}): LogoBlock => ({
	id: 'logo',
	type: 'logo',
	format: 'full',
	variant: 'auto',
	align: 'center',
	width: 'auto',
	visibleIf: null,
	...fields,
})

let mounted: Mounted | null = null

function render(block: LogoBlock, branding: Branding): HTMLElement {
	vi.stubGlobal('useDmsAppConfig', () => ({ branding: { logo: branding } }))
	mounted = mount(BlockLogo, { block }, { UIcon: slotStub('UIcon') })
	return mounted.host
}

const imageOf = (host: HTMLElement): HTMLImageElement | null =>
	host.querySelector('img')

beforeEach(() => {
	stubNuxtGlobals()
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

describe('logo block on the canvas', () => {
	it('draws the e-mail logo over an SVG default logo, as the sent e-mail does', () => {
		const host = render(logo(), {
			default: { light: SVG },
			email: { light: EMAIL_PNG },
		})
		expect(imageOf(host)?.getAttribute('src')).toBe(EMAIL_PNG)
	})

	it('draws the light logo on the white paper for Auto, never the dark one', () => {
		const host = render(logo({ variant: 'auto' }), {
			email: { light: EMAIL_PNG, dark: EMAIL_DARK_PNG },
		})
		expect(imageOf(host)?.getAttribute('src')).toBe(EMAIL_PNG)
		expect(host.querySelectorAll('img')).toHaveLength(1)
	})

	it('draws the dark logo when the block asks for the dark one', () => {
		const host = render(logo({ variant: 'dark' }), {
			email: { light: EMAIL_PNG, dark: EMAIL_DARK_PNG },
		})
		expect(imageOf(host)?.getAttribute('src')).toBe(EMAIL_DARK_PNG)
	})

	it('draws the collapsed logo for the collapsed format, whatever the e-mail logo', () => {
		const host = render(logo({ format: 'collapsed' }), {
			email: { light: EMAIL_PNG },
			default: { light: DEFAULT_PNG },
			collapsed: { light: 'https://cdn.acme.com/icon.png' },
		})
		expect(imageOf(host)?.getAttribute('src')).toBe(
			'https://cdn.acme.com/icon.png',
		)
	})

	it('is 60 px tall at its own ratio for an automatic width', () => {
		const image = elementAs(
			imageOf(render(logo(), { default: { light: DEFAULT_PNG } })),
			HTMLImageElement,
		)
		expect(image.className).toContain('h-15')
		expect(image.style.width).toBe('')
	})

	it('is as wide as the block says, never wider than the paper: a fixed height fails it', () => {
		const image = elementAs(
			imageOf(
				render(logo({ width: 140 }), { default: { light: DEFAULT_PNG } }),
			),
			HTMLImageElement,
		)
		expect(image.style.width).toBe('140px')
		expect(image.style.maxWidth).toBe('100%')
		expect(image.style.height).toBe('auto')
		expect(image.className).not.toContain('h-15')
	})

	it('sits where the block aligns it', () => {
		const sides = (['left', 'center', 'right'] as const).map((align) => {
			const host = render(logo({ align }), {
				default: { light: DEFAULT_PNG },
			})
			const row = elementAs(host.firstElementChild, HTMLElement)
			mounted?.unmount()
			mounted = null
			return row.className
		})
		expect(sides[0]).toContain('justify-start')
		expect(sides[1]).toContain('justify-center')
		expect(sides[2]).toContain('justify-end')
	})

	it('says no e-mail-compatible logo is set when the only one is an SVG a mail client refuses', () => {
		const host = render(logo(), { default: { light: SVG } })
		expect(host.querySelector('img')).toBeNull()
		expect(host.textContent).toContain(MISSING)
	})

	it('says it too when the design system holds no logo at all', () => {
		const host = render(logo(), {})
		expect(host.querySelector('img')).toBeNull()
		expect(host.textContent).toContain(MISSING)
	})

	it('does not fall back to the default logo when the e-mail logo is refused', () => {
		const host = render(logo(), {
			default: { light: DEFAULT_PNG },
			email: { light: SVG },
		})
		expect(host.querySelector('img')).toBeNull()
		expect(host.textContent).toContain(MISSING)
	})
})

describe('logo block on the canvas in a preview', () => {
	it('draws the logo the local dashboard serves, as the e-mail rendered in development does; a block that ignores the preview fails it', () => {
		design.preview = true
		vi.stubGlobal('useDmsRuntimeConfig', () => ({
			public: { dms: { clientBaseUrl: LOCAL_BASE_URL } },
		}))
		const host = render(logo(), { email: { light: '/assets/logo-email.png' } })
		expect(imageOf(host)?.getAttribute('src')).toBe(
			`${LOCAL_BASE_URL}/assets/logo-email.png`,
		)
	})

	it('keeps the public-only rule outside a preview', () => {
		vi.stubGlobal('useDmsRuntimeConfig', () => ({
			public: { dms: { clientBaseUrl: LOCAL_BASE_URL } },
		}))
		const host = render(logo(), { email: { light: '/assets/logo-email.png' } })
		expect(host.querySelector('img')).toBeNull()
	})
})
