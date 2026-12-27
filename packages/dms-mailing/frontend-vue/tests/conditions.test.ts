import { describe, expect, it } from 'vitest'
import { describeCondition, evaluateCondition } from '../app/utils/conditions'
import type { JsonValue } from '../app/utils/guards'

describe('conditions', () => {
	it('describes with translated operator labels', () => {
		expect(
			describeCondition(
				{ path: 'a', operator: 'ne', value: '1' },
				(key) => key.split('.').at(-1) ?? key,
			),
		).toBe('a ne 1')
	})
})

describe('evaluateCondition', () => {
	const data = { order: { total: 120, country: 'BE', isFirstOrder: false } }
	it('reads an empty list as empty, and compares no number with a blank value', () => {
		const passes = (operator: 'truthy' | 'falsy' | 'lt', total: JsonValue) =>
			evaluateCondition(
				{ path: 'order.total', operator, value: '5' },
				{ order: { total } },
			)
		expect([passes('truthy', []), passes('falsy', [])]).toEqual([false, true])
		expect(passes('truthy', ['one'])).toBe(true)
		for (const blank of [null, '', ' ', []])
			expect(passes('lt', blank)).toBe(false)
		expect(passes('lt', '4')).toBe(true)
	})
	it('evaluates like the backend engine', () => {
		expect(
			evaluateCondition(
				{ path: 'order.isFirstOrder', operator: 'truthy', value: '' },
				data,
			),
		).toBe(false)
		expect(
			evaluateCondition(
				{ path: 'order.isFirstOrder', operator: 'falsy', value: '' },
				data,
			),
		).toBe(true)
		expect(
			evaluateCondition(
				{ path: 'order.country', operator: 'eq', value: 'BE' },
				data,
			),
		).toBe(true)
		expect(
			evaluateCondition(
				{ path: 'order.country', operator: 'ne', value: 'BE' },
				data,
			),
		).toBe(false)
		expect(
			evaluateCondition(
				{ path: 'order.total', operator: 'gt', value: '100' },
				data,
			),
		).toBe(true)
		expect(
			evaluateCondition(
				{ path: 'order.total', operator: 'lt', value: '100' },
				data,
			),
		).toBe(false)
		expect(
			evaluateCondition(
				{ path: 'missing.path', operator: 'truthy', value: '' },
				data,
			),
		).toBe(false)
	})
})
