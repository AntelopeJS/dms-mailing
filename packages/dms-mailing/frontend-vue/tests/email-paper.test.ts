import { describe, expect, it } from 'vitest'
import { EMAIL_PAPER_STYLE } from '../app/utils/email-paper'
import resolved from './fixtures/dms-design-resolved'

describe('the e-mail paper style', () => {
	it('holds the light value of each colour the mode changes: a dark value fails it', () => {
		const changing = Object.keys(resolved.light).filter(
			(name) =>
				resolved.light[name] !== resolved.dark[name] &&
				!name.includes('shadow'),
		)
		expect(changing).toContain('--ui-bg')
		expect(Object.keys(EMAIL_PAPER_STYLE).sort()).toEqual(changing.sort())
		for (const name of changing)
			expect(EMAIL_PAPER_STYLE[name]).toBe(resolved.light[name])
	})

	it('leaves the shadows to the page: a dark-mode paper casting a light shadow fails it', () => {
		expect(
			Object.keys(EMAIL_PAPER_STYLE).filter((name) => name.includes('shadow')),
		).toEqual([])
	})
})
