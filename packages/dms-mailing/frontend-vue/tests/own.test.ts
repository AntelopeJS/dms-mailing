import { computed, reactive } from 'vue'
import { describe, expect, it } from 'vitest'
import { own } from '../app/utils/own'

describe('own', () => {
	it('answers a key the table holds', () => {
		expect(own({ en: 1 }, 'en')).toBe(1)
	})

	it('answers undefined for a key the table only inherits', () => {
		expect(own({ en: 1 }, 'constructor')).toBeUndefined()
		expect(own({ en: 1 }, 'toString')).toBeUndefined()
	})

	it('answers undefined without a table', () => {
		expect(own(null, 'en')).toBeUndefined()
		expect(own(undefined, 'en')).toBeUndefined()
	})
})

describe('own on a reactive table', () => {
	it('recomputes when the key is added later', () => {
		const table = reactive<Record<string, number>>({})
		const found = computed(() => own(table, 'fr'))
		expect(found.value).toBeUndefined()
		table.fr = 2
		expect(found.value).toBe(2)
	})
})
