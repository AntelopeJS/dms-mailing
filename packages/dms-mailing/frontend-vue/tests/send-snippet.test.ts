import { describe, expect, it } from 'vitest'
import { childObject, type JsonObject } from '../app/utils/guards'
import { exampleVariables, sendSnippet } from '../app/utils/send-snippet'

describe('exampleVariables', () => {
	it('nests the paths, system URLs included, with test values or examples', () => {
		expect(
			exampleVariables({
				slug: 'password-reset',
				locale: 'en',
				variables: [
					{ path: 'user.firstName', type: 'string' },
					{ path: 'reset.url', type: 'url' },
					{ path: 'order.items[].name', type: 'string' },
					{ path: 'unsubscribeUrl', type: 'url' },
					{ path: 'user', type: 'string' },
				],
				testData: { user: { firstName: 'Sofie' } },
			}),
		).toEqual({
			user: { firstName: 'Sofie' },
			reset: { url: 'https://…' },
			order: { items: [] },
			unsubscribeUrl: 'https://…',
		})
	})
})

describe('exampleVariables of a list', () => {
	it('keeps the list when the content also reads its length or an item', () => {
		expect(
			exampleVariables({
				slug: 'order',
				locale: 'en',
				variables: [
					{ path: 'order.lines', type: 'array' },
					{ path: 'order.lines.0.label', type: 'string' },
					{ path: 'order.lines.length', type: 'number' },
				],
				testData: { order: { lines: [{ label: 'Chair' }] } },
			}),
		).toEqual({ order: { lines: [{ label: 'Chair' }] } })
	})
})

describe('sendSnippet', () => {
	it('writes a call with every required parameter', () => {
		const snippet = sendSnippet({
			slug: 'password-reset',
			locale: 'fr',
			variables: [{ path: 'reset.url', type: 'url' }],
			testData: {},
		})
		expect(snippet).toBe(
			[
				'await SendTemplate("password-reset", {',
				'  tenantId,',
				'  to: customer.email,',
				'  locale: "fr",',
				'  variables: {',
				'    reset: {',
				'      url: "https://…"',
				'    }',
				'  },',
				'});',
			].join('\n'),
		)
	})
})

describe('childObject with inherited keys', () => {
	it('creates a fresh object instead of returning inherited prototype properties', () => {
		const root: JsonObject = {}
		const created = childObject(root, 'constructor')
		expect(created).toEqual({})
		expect(Object.hasOwn(root, 'constructor')).toBe(true)
		expect(childObject(root, 'constructor')).toBe(created)
	})
})
