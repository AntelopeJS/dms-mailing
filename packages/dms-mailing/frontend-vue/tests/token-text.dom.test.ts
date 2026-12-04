import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import TokenText from '../app/components/TokenText.vue'
import { mount, stubNuxtGlobals } from './helpers/nuxt-globals'
import type { Mounted } from './helpers/nuxt-globals'

let mounted: Mounted | null = null

beforeEach(() => stubNuxtGlobals())

afterEach(() => {
	mounted?.unmount()
	mounted = null
})

describe('a variable chip', () => {
	it('draws in the primary role, on the e-mail as in the envelope: an info or fixed palette fails it', () => {
		mounted = mount(TokenText, { text: 'Hi {{customer.firstName}}!' }, {})
		const chip = [...mounted.host.querySelectorAll('span span')].find(
			(span) => span.textContent?.trim() === '{{customer.firstName}}',
		)
		const classes = chip?.className.split(/\s+/) ?? []
		expect(classes).toEqual(
			expect.arrayContaining([
				'bg-primary/10',
				'text-primary',
				'ring-primary/25',
			]),
		)
		expect(chip?.className).not.toMatch(/info|cyan/)
	})
})
