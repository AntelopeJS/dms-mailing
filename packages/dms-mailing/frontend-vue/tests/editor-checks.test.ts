import { describe, expect, it } from 'vitest'
import { expectDefined } from './helpers/narrow'
import {
	contentChecks,
	missingRequired,
	openIssueCount,
	publishBlockers,
	publishChecks,
	testDataChecks,
	tokenChecks,
	undeclaredPaths,
} from '../app/utils/editor-checks'
import type {
	Block,
	TemplateContent,
	VariableDefinition,
} from '../app/types/mailing'

const VARIABLES: VariableDefinition[] = [
	{ path: 'order.number', type: 'string', required: true },
	{ path: 'order.isFirstOrder', type: 'boolean', required: false },
]

const BLOCKS: Block[] = [
	{
		id: 'if1',
		type: 'if',
		condition: { path: 'order.isFirstOrder', operator: 'truthy', value: '' },
		children: [],
		elseChildren: null,
		visibleIf: null,
	},
]

const INPUT = {
	variables: VARIABLES,
	detected: ['order.number', 'order.isFirstOrder', 'order.trackingUrl'],
	data: { order: { number: '#1', isFirstOrder: false } },
	blocks: BLOCKS,
}

describe('editor checks', () => {
	it('finds undeclared paths and required ones missing from the data', () => {
		expect(undeclaredPaths(INPUT.detected, VARIABLES)).toEqual([
			'order.trackingUrl',
		])
		expect(missingRequired(VARIABLES, {})).toEqual(['order.number'])
		expect(missingRequired(VARIABLES, INPUT.data)).toEqual([])
	})
	it('lists the publish warnings', () => {
		expect(
			publishChecks({ ...INPUT, data: {} }).map((check) => check.key),
		).toEqual([
			'dms_mailing.editor.checks.undeclared',
			'dms_mailing.editor.checks.required_missing',
		])
	})
	it('reports coverage and how each condition evaluates', () => {
		const checks = testDataChecks(INPUT)
		expect(
			checks.map((check) => [check.state, check.key.split('.').at(-1)]),
		).toEqual([
			['ok', 'required_covered'],
			['warn', 'missing_undeclared'],
			['info', 'condition_false'],
		])
		expect(checks[0]?.params).toEqual({ count: 1 })
		expect(openIssueCount(checks)).toBe(1)
	})
	it('flags a required variable the content does not use when the data lacks it', () => {
		const checks = testDataChecks({ ...INPUT, detected: [], data: {} })
		expect(checks.map((check) => check.key.split('.').at(-1))).toEqual([
			'required_missing',
			'condition_false',
		])
	})
})

const FOOTER: Block = {
	id: 'footer',
	type: 'footer',
	text: '',
	unsubscribeLabel: 'Unsubscribe',
	preferencesLabel: 'Preferences',
	visibleIf: null,
}

const PARAGRAPH: Block = {
	id: 'p1',
	type: 'paragraph',
	text: 'Hello',
	align: 'left',
	visibleIf: null,
}

const CONTENT: TemplateContent = {
	locales: {
		en: { subject: 'Hi', preheader: '', blocks: [PARAGRAPH, FOOTER] },
		fr: { subject: ' ', preheader: '', blocks: [FOOTER] },
		de: { subject: 'Hallo', preheader: '', blocks: [PARAGRAPH] },
	},
}

describe('content checks', () => {
	it('blocks a publish on a blank subject', () => {
		expect(publishBlockers(CONTENT).map((check) => check.params)).toEqual([
			{ locale: 'FR' },
		])
	})
	it('warns about an empty body, a missing footer and a missing locale', () => {
		const checks = contentChecks({
			content: CONTENT,
			locales: ['en', 'fr', 'de', 'nl'],
			fallback: 'en',
			hasLogo: () => true,
		})
		expect(
			checks.map((check) => [check.key.split('.').at(-1), check.params]),
		).toEqual([
			['no_blocks', { locale: 'FR' }],
			['no_footer', { locale: 'DE' }],
			['missing_locale', { locale: 'NL', fallback: 'EN' }],
		])
	})
	it('names the locale a missing one really falls back to', () => {
		const checks = contentChecks({
			content: { locales: { fr: expectDefined(CONTENT.locales.fr) } },
			locales: ['en', 'fr'],
			fallback: 'en',
			hasLogo: () => true,
		})
		expect(checks.at(-1)?.params).toEqual({ locale: 'EN', fallback: 'FR' })
	})
})

const LOGO: Block = {
	id: 'logo',
	type: 'logo',
	format: 'full',
	variant: 'auto',
	align: 'center',
	width: 'auto',
	visibleIf: null,
}

const withBlocks = (blocks: Block[]): TemplateContent => ({
	locales: { en: { subject: 'Hi', preheader: '', blocks } },
})

const logoWarnings = (
	content: TemplateContent,
	hasLogo: (choice: { format: string; variant: string }) => boolean,
) =>
	contentChecks({ content, locales: ['en'], fallback: 'en', hasLogo })
		.filter((check) => check.key.endsWith('.logo_missing'))
		.map((check) => check.params)

describe('logo checks', () => {
	it('warns when a logo block resolves to no logo a mail client can load: a publish that says nothing fails it', () => {
		expect(
			logoWarnings(withBlocks([LOGO, PARAGRAPH, FOOTER]), () => false),
		).toEqual([{ locale: 'EN' }])
	})
	it('says nothing when the design system has the logo the block chooses', () => {
		expect(
			logoWarnings(withBlocks([LOGO, PARAGRAPH, FOOTER]), () => true),
		).toEqual([])
	})
	it('asks about the format and the variant each logo block chooses', () => {
		const asked: string[] = []
		logoWarnings(
			withBlocks([
				{ ...LOGO, id: 'a', format: 'collapsed', variant: 'dark' },
				{ ...LOGO, id: 'b' },
				PARAGRAPH,
				FOOTER,
			]),
			({ format, variant }) => {
				asked.push(`${format}/${variant}`)
				return true
			},
		)
		expect(asked).toEqual(['collapsed/dark', 'full/auto'])
	})
	it('finds a logo block inside a condition', () => {
		const gate: Block = {
			id: 'gate',
			type: 'if',
			condition: { path: 'vip', operator: 'truthy', value: '' },
			children: [LOGO],
			elseChildren: null,
			visibleIf: null,
		}
		expect(
			logoWarnings(withBlocks([gate, PARAGRAPH, FOOTER]), () => false),
		).toHaveLength(1)
	})
	it('says nothing for a template with no logo block, whatever the design system has', () => {
		expect(logoWarnings(withBlocks([PARAGRAPH, FOOTER]), () => false)).toEqual(
			[],
		)
	})
	it('does not count a logo as the content of an e-mail: a logo and a footer alone still warn about an empty body', () => {
		const keys = contentChecks({
			content: withBlocks([LOGO, FOOTER]),
			locales: ['en'],
			fallback: 'en',
			hasLogo: () => true,
		}).map((check) => check.key.split('.').at(-1))
		expect(keys).toEqual(['no_blocks'])
	})
})

describe('footer and token checks', () => {
	it('warns about a second footer and a footer before other blocks', () => {
		const checks = contentChecks({
			content: {
				locales: {
					en: {
						subject: 'Hi',
						preheader: '',
						blocks: [FOOTER, PARAGRAPH, { ...FOOTER, id: 'footer2' }],
					},
					fr: { subject: 'Salut', preheader: '', blocks: [FOOTER, PARAGRAPH] },
				},
			},
			locales: ['en', 'fr'],
			fallback: 'en',
			hasLogo: () => true,
		})
		expect(
			checks.map((check) => [check.key.split('.').at(-1), check.params.locale]),
		).toEqual([
			['many_footers', 'EN'],
			['footer_not_last', 'FR'],
		])
	})
	it('flags malformed tokens and objects or lists printed as text', () => {
		const content: TemplateContent = {
			locales: {
				en: {
					subject: 'Order {{order.number}} {{ order number }}',
					preheader: '{{order}}',
					blocks: [
						{ ...PARAGRAPH, text: 'Lines: {{order.lines}} {{order.total}}' },
						FOOTER,
					],
				},
			},
		}
		const total = { value: 4800, currency: 'EUR' }
		const data = { order: { number: '#1', total, lines: [{ sku: 'a' }] } }
		expect(
			tokenChecks(content, data).map((check) => [
				check.key.split('.').at(-1),
				check.params,
			]),
		).toEqual([
			['invalid_token', { locale: 'EN', token: '{{ order number }}' }],
			['token_not_text', { path: 'order' }],
			['token_not_text', { path: 'order.lines' }],
		])
	})
})
