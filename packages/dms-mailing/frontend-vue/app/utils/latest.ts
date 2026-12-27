/**
 * Orders the requests of one reader: each `start()` answers whether its
 * request is still the last one started, so a slow answer to an older request
 * is told apart and dropped.
 */
export function latestRequest(): () => () => boolean {
	let started = 0
	return () => {
		started += 1
		const request = started
		return () => request === started
	}
}
