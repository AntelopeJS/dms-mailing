import { emailStylesOf } from '#dms-layout/app/emails/components/index'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Component, createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import MailingBlocks from '../app/emails/components/MailingBlocks.vue'
import type { ResolvedBlock } from '../app/types/mailing'
import { EMAIL_PALETTE_VARIABLES } from '../../src/engine/email-palette'
import resolved from './fixtures/dms-design-resolved'

const ELEMENTS = {
	EImg: 'img',
	EHeading: 'h1',
	EText: 'p',
	ESection: 'section',
	ERow: 'div',
	EColumn: 'div',
	EButton: 'a',
	EHr: 'hr',
	ELink: 'a',
}

const BLOCKS: ResolvedBlock[] = [
	{ id: 'h', type: 'heading', text: 'Hello', align: 'left', size: 24 },
	{ id: 'p', type: 'paragraph', text: 'Body', align: 'left' },
	{ id: 'c', type: 'code', text: '482913' },
	{ id: 'l', type: 'list', rows: [{ label: 'Chair', value: '64' }] },
	{ id: 't', type: 'total', label: 'Total', value: '64' },
	{
		id: 'b',
		type: 'button',
		text: 'Go',
		href: 'https://x.test',
		align: 'center',
	},
	{ id: 'd', type: 'divider' },
	{
		id: 'f',
		type: 'footer',
		text: 'Acme SA',
		unsubscribeLabel: 'Unsubscribe',
		preferencesLabel: 'Preferences',
		unsubscribeUrl: 'https://u.test',
		preferencesUrl: 'https://p.test',
	},
]

const HEX = /#[\da-f]{6}\b/giu

function element(tag: string): Component {
	return defineComponent({
		inheritAttrs: false,
		setup:
			(_, { attrs, slots }) =>
			() =>
				h(tag, { style: attrs.style }, slots.default?.()),
	})
}

async function render(footerOnly: boolean): Promise<string> {
	const app = createSSRApp(MailingBlocks, { blocks: BLOCKS, footerOnly })
	Object.entries(ELEMENTS).forEach(([name, tag]) =>
		app.component(name, element(tag)),
	)
	return renderToString(app)
}

beforeEach(() => {
	vi.stubGlobal('useDmsAppConfig', () => ({ branding: { logo: {} } }))
	vi.stubGlobal('useDmsRuntimeConfig', () => ({
		public: { dms: { clientBaseUrl: '' } },
	}))
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('e-mail block colors', () => {
	it('are design values only: a block or footer style with a written hex fails it', async () => {
		const values = new Set(Object.values(resolved.light))
		const colors = [
			...((await render(false)).match(HEX) ?? []),
			...((await render(true)).match(HEX) ?? []),
		]
		expect(colors.length).toBeGreaterThan(0)
		expect(colors.filter((color) => !values.has(color.toLowerCase()))).toEqual(
			[],
		)
	})

	it('give the footer text and links the dimmed text token: a footer grey of its own fails it', async () => {
		const footer = await render(true)
		const dimmed = resolved.light['--ui-text-dimmed']
		expect(dimmed).toBe('#666d74')
		expect(footer.match(HEX)).toEqual([
			resolved.light['--ui-border'],
			dimmed,
			dimmed,
			dimmed,
		])
	})

	it('fill the button with the primary action and its ink: a near-black button fails it', async () => {
		const body = await render(false)
		expect(body).toContain(
			`background-color:${resolved.light['--dms-accent-fill']}`,
		)
		expect(body).toContain(`color:${resolved.light['--dms-accent-on-fill']}`)
	})
})

describe('the fallback palette', () => {
	it('reads the variables the DMS e-mail styles read: a palette field mapped to another variable fails it', () => {
		const variables = Object.values(EMAIL_PALETTE_VARIABLES)
		const light = Object.fromEntries(
			variables.map((variable, index) => [
				variable,
				`#0000${String(index + 10)}`,
			]),
		)
		const styles = emailStylesOf({ light, dark: light })
		const color = (field: keyof typeof EMAIL_PALETTE_VARIABLES) =>
			light[EMAIL_PALETTE_VARIABLES[field]]
		expect({
			page: styles.main.backgroundColor,
			card: styles.card.backgroundColor,
			heading: styles.heading.color,
			text: styles.text.color,
			surface: styles.otp.box.backgroundColor,
			border: styles.divider.borderTop.split(' ').at(-1),
			action: styles.button.backgroundColor,
			actionInk: styles.button.color,
			footer: styles.footer.color,
			code: styles.otp.code.color,
		}).toEqual({
			page: color('page'),
			card: color('card'),
			heading: color('heading'),
			text: color('text'),
			surface: color('surface'),
			border: color('border'),
			action: color('action'),
			actionInk: color('actionInk'),
			footer: color('footer'),
			code: color('heading'),
		})
	})
})
