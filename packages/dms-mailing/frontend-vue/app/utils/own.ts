/**
 * The value a table holds under `key` itself, and `undefined` for a key it
 * only inherits such as `constructor` or `toString`. Listing the keys first
 * subscribes a reactive table to its additions, which `Object.hasOwn` alone
 * does not.
 */
export function own<Value>(
	table: Readonly<Record<string, Value>> | null | undefined,
	key: string,
): Value | undefined {
	if (!table) return undefined
	return Object.keys(table).includes(key) && Object.hasOwn(table, key)
		? table[key]
		: undefined
}
