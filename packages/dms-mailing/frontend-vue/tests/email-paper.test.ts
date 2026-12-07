import { describe, expect, it } from 'vitest'
import { EMAIL_PAPER_STYLE } from '../app/utils/email-paper'
import resolved from './fixtures/dms-design-resolved'

describe('the e-mail paper style', () => {
	it('holds the light value of the colours the e-mail reads: a dark value fails it', () => {
		for (const name of [
			'--ui-bg',
			'--ui-text-toned',
			'--ui-border',
			'--dms-accent-fill',
			'--dms-accent-on-fill',
		])
			expect(EMAIL_PAPER_STYLE[name]).toBe(resolved.light[name])
		expect(EMAIL_PAPER_STYLE['--ui-bg']).not.toBe(resolved.dark['--ui-bg'])
	})

	it('leaves shadows and Tailwind palettes to the page: a light shadow on a dark page fails it', () => {
		expect(
			Object.keys(EMAIL_PAPER_STYLE).filter(
				(name) => name.includes('shadow') || name.startsWith('--color-'),
			),
		).toEqual([])
	})
})
