import EmailLayout from '#dms-layout/app/emails/components/EmailLayout.vue'
import { emailStyles } from '#dms-layout/app/emails/components/index'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
	type Component,
	createSSRApp,
	defineComponent,
	h,
	type VNode,
} from 'vue'
import { renderToString } from 'vue/server-renderer'
import EmailMailingTemplate from '../app/emails/EmailMailingTemplate.vue'
import MailingBlocks from '../app/emails/components/MailingBlocks.vue'
import type {
	LocaleContent,
	LogoBlock,
	ResolvedBlock,
	ResolvedEmail,
	TemplateContent,
} from '../app/types/mailing'
import { resolveEmail } from '../../src/engine/resolve'
import {
	serializeContent,
	storedContentSchema,
} from '../../src/validation/stored-content.schema'
import design from './fixtures/dms-design'

const CLIENT_BASE_URL = 'https://dms.acme.com'
const SVG = '/logo.svg'
const EMAIL_PNG = 'https://cdn.acme.com/email-logo.png'
const EMAIL_DARK_PNG = 'https://cdn.acme.com/email-logo-dark.png'
const DEFAULT_PNG = 'https://cdn.acme.com/logo.png'
const DARK_SCHEME = '(prefers-color-scheme: dark)'
const VIEWPORT = 'width=device-width, initial-scale=1'

/**
 * Vue's server renderer leaves hydration comments that the DMS e-mail renderer
 * strips (`stripSsrMarkers`): fragment brackets and the empty `v-if` branch.
 */
const SSR_MARKERS = /<!--(?:\[|\]|v-if)?-->/g

const ELEMENTS = {
	EHtml: 'html',
	EHead: 'head',
	EBody: 'body',
	EPreview: 'div',
	EContainer: 'section',
	ESection: 'section',
	EImg: 'img',
	EHeading: 'h1',
	EText: 'p',
	ERow: 'div',
	EColumn: 'div',
	EButton: 'a',
	EHr: 'hr',
	ELink: 'a',
}

/** An e-mail element standing for the DMS renderer's: every attribute is kept. */
function element(tag: string): Component {
	return defineComponent({
		inheritAttrs: false,
		setup:
			(_, { attrs, slots }) =>
			() =>
				h(tag, attrs, slots.default?.()),
	})
}

interface Modes {
	light?: string
	dark?: string
}

interface Branding {
	default?: Modes
	collapsed?: Modes
	email?: Modes
}

async function render(root: Component, branding: Branding): Promise<string> {
	vi.stubGlobal('useDmsAppConfig', () => ({ branding: { logo: branding } }))
	vi.stubGlobal('useDmsRuntimeConfig', () => ({
		public: { dms: { clientBaseUrl: CLIENT_BASE_URL } },
	}))
	const app = createSSRApp(root)
	Object.entries(ELEMENTS).forEach(([name, tag]) =>
		app.component(name, element(tag)),
	)
	return (await renderToString(app)).replace(SSR_MARKERS, '')
}

const logoBlock = (fields: Partial<LogoBlock> = {}): ResolvedBlock => ({
	id: 'logo',
	type: 'logo',
	format: 'full',
	variant: 'auto',
	align: 'center',
	width: 'auto',
	...fields,
})

const blocksOnly = (
	blocks: ResolvedBlock[],
	branding: Branding,
): Promise<string> =>
	render(
		defineComponent({ setup: () => () => h(MailingBlocks, { blocks }) }),
		branding,
	)

const WITH_DARK: Branding = {
	default: { light: DEFAULT_PNG },
	email: { light: EMAIL_PNG, dark: EMAIL_DARK_PNG },
}

const imageStyle = (html: string): string =>
	/<img[^>]*style="([^"]*)"/.exec(html)?.[1] ?? ''

beforeEach(() => {
	design.preview = false
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('the logo block in an e-mail', () => {
	it('draws the DMS logo as the frame did: a centred 60 px image in a section with the logo margin, a dark-mode source beside it', async () => {
		const html = await blocksOnly([logoBlock()], WITH_DARK)
		expect(html).toBe(
			`<section style="margin-bottom:32px;"><picture><source media="${DARK_SCHEME}" srcset="${EMAIL_DARK_PNG}"><img src="${EMAIL_PNG}" alt style="height:60px;margin:0 auto;display:block;"></picture></section>`,
		)
	})

	it('draws a bare image when no other source swaps in', async () => {
		const html = await blocksOnly([logoBlock()], {
			default: { light: DEFAULT_PNG },
		})
		expect(html).toBe(
			`<section style="margin-bottom:32px;"><img src="${DEFAULT_PNG}" alt style="height:60px;margin:0 auto;display:block;"></section>`,
		)
	})

	it('draws a light or dark variant as one image with no swap: a picture for them fails it', async () => {
		const light = await blocksOnly([logoBlock({ variant: 'light' })], WITH_DARK)
		const dark = await blocksOnly([logoBlock({ variant: 'dark' })], WITH_DARK)
		expect(light).not.toContain('<picture')
		expect(light).toContain(`src="${EMAIL_PNG}"`)
		expect(dark).not.toContain('<picture')
		expect(dark).toContain(`src="${EMAIL_DARK_PNG}"`)
	})

	it('moves only the margin for the other alignments of an automatic width', async () => {
		const left = await blocksOnly([logoBlock({ align: 'left' })], WITH_DARK)
		const right = await blocksOnly([logoBlock({ align: 'right' })], WITH_DARK)
		expect(imageStyle(left)).toBe(
			'height:60px;margin:0 auto 0 0;display:block;',
		)
		expect(imageStyle(right)).toBe(
			'height:60px;margin:0 0 0 auto;display:block;',
		)
	})

	it('sets a width in pixels at the image ratio, capped to the card: a fixed height fails it', async () => {
		const centred = await blocksOnly([logoBlock({ width: 180 })], WITH_DARK)
		const left = await blocksOnly(
			[logoBlock({ width: 180, align: 'left' })],
			WITH_DARK,
		)
		expect(imageStyle(centred)).toBe(
			'width:180px;max-width:100%;height:auto;display:block;margin:0 auto;',
		)
		expect(imageStyle(left)).toBe(
			'width:180px;max-width:100%;height:auto;display:block;margin:0 auto 0 0;',
		)
	})

	it('draws nothing when no logo a mail client can load is left: no empty section, no broken image', async () => {
		const html = await blocksOnly([logoBlock()], { default: { light: SVG } })
		expect(html).toBe('')
	})

	it('draws the logo wherever the block sits, not only on top', async () => {
		const heading: ResolvedBlock = {
			id: 'h',
			type: 'heading',
			text: 'Hello',
			align: 'left',
			size: 24,
		}
		const html = await blocksOnly([heading, logoBlock()], WITH_DARK)
		expect(html.indexOf('Hello')).toBeLessThan(html.indexOf('<img'))
	})
})

describe('the button block in an e-mail', () => {
	const buttonTo = (href: string): Promise<string> =>
		blocksOnly(
			[{ id: 'b', type: 'button', text: 'Track it', href, align: 'left' }],
			{},
		)

	it('is left out when its link is empty: a button that leads nowhere fails it', async () => {
		expect(await buttonTo('https://x.test/1')).toContain('Track it')
		expect(await buttonTo('')).toBe('')
	})
})

const LEGACY_CONTENT: TemplateContent = {
	locales: {
		en: {
			subject: 'Order {{order}}',
			preheader: 'We are on it',
			blocks: [
				{
					id: 'h',
					type: 'heading',
					text: 'Thanks {{name}}',
					align: 'left',
					size: 24,
					visibleIf: null,
				},
				{
					id: 'p',
					type: 'paragraph',
					text: 'Your order {{order}} is on its way.',
					align: 'left',
					visibleIf: null,
				},
				{
					id: 'f',
					type: 'footer',
					text: 'Acme SA',
					unsubscribeLabel: '',
					preferencesLabel: '',
					visibleIf: null,
				},
			],
		},
	},
}

const DATA = { name: 'Sofie', order: 'A9' }

/** The stored JSON of a template written before the logo became a block: no format marker. */
const LEGACY_JSON = JSON.stringify(LEGACY_CONTENT)

function emailOf(locale: LocaleContent): ResolvedEmail {
	return resolveEmail(locale, DATA, 'send')
}

/** The e-mail as the frame drew it before: the DMS layout, its logo injected. */
function oldTemplate(email: ResolvedEmail): Component {
	return defineComponent({
		setup: () => () =>
			h(
				EmailLayout,
				{
					lang: 'en',
					preheader: email.preheader,
					divider: false,
					logoAlt: '',
					publicLogoOnly: true,
				},
				{
					head: (): VNode[] => [
						h('meta', { name: 'viewport', content: VIEWPORT }),
						h('title', email.subject),
					],
					default: () => h(MailingBlocks, { blocks: email.blocks }),
					footer: () =>
						h(MailingBlocks, { blocks: email.blocks, footerOnly: true }),
				},
			),
	})
}

const newTemplate = (email: ResolvedEmail): Component =>
	defineComponent({
		setup: () => () => h(EmailMailingTemplate, { locale: 'en', email }),
	})

/** The English locale of `json` as the module reads it from storage. */
function storedLocale(json: string): LocaleContent {
	const locale = storedContentSchema.parse(JSON.parse(json)).locales.en
	if (!locale) throw new Error('the fixture has no English locale')
	return locale
}

/** The English locale of the legacy content as it was read before the upgrade existed: no logo block. */
function unupgradedLocale(): LocaleContent {
	const locale = LEGACY_CONTENT.locales.en
	if (!locale) throw new Error('the fixture has no English locale')
	return locale
}

describe('a template stored before the logo became a block', () => {
	const brandings: [string, Branding][] = [
		['an e-mail logo with distinct light and dark PNGs', WITH_DARK],
		['a default light PNG only', { default: { light: DEFAULT_PNG } }],
		['an SVG-only branding', { default: { light: SVG, dark: SVG } }],
	]

	for (const [name, branding] of brandings) {
		it(`sends the HTML it sent before, for ${name}: a frame or a logo block that differs from the DMS logo fails it`, async () => {
			const before = await render(
				oldTemplate(emailOf(unupgradedLocale())),
				branding,
			)
			const after = await render(
				newTemplate(emailOf(storedLocale(LEGACY_JSON))),
				branding,
			)
			expect(after).toBe(before)
			expect(before).toContain('Thanks Sofie')
		})
	}

	it('still draws a logo at all for the PNG brandings, so the comparison above is not two logo-free e-mails', async () => {
		const html = await render(
			newTemplate(emailOf(storedLocale(LEGACY_JSON))),
			WITH_DARK,
		)
		expect(html).toContain(`src="${EMAIL_PNG}"`)
		expect(html).toContain(`srcset="${EMAIL_DARK_PNG}"`)
	})
})

describe('a template saved after the logo became a block', () => {
	const blank: LocaleContent = {
		subject: 'Hello',
		preheader: '',
		blocks: [
			{
				id: 'p',
				type: 'paragraph',
				text: 'Hi',
				align: 'left',
				visibleIf: null,
			},
		],
	}

	it('sends no image when it holds no logo block, whatever the design system has: a frame that injects the logo fails it', async () => {
		const stored = serializeContent({ locales: { en: blank } })
		const html = await render(
			newTemplate(emailOf(storedLocale(stored))),
			WITH_DARK,
		)
		expect(html).not.toContain('<img')
		expect(html).not.toContain(EMAIL_PNG)
	})

	it('keeps the frame the DMS e-mails use: page, container and card, with the viewport and the title', async () => {
		const stored = serializeContent({ locales: { en: blank } })
		const html = await render(
			newTemplate(emailOf(storedLocale(stored))),
			WITH_DARK,
		)
		expect(html).toContain(`<meta name="viewport" content="${VIEWPORT}">`)
		expect(html).toContain('<title>Hello</title>')
		expect(html).toContain(
			`<section style="background-color:${emailStyles.card.backgroundColor};`,
		)
	})
})
