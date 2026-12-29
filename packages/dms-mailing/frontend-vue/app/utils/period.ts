const DAY_MS = 86_400_000

/** Hour and minute on a 24-hour clock, the way the cards stamp "updated 14:32". */
export const CLOCK_FORMAT: Intl.DateTimeFormatOptions = {
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23',
}

/** Whether `at` falls within the next 24 hours: "tonight" rather than a date. */
export function isWithinADay(at: Date | string, now: Date): boolean {
	const delay = new Date(at).getTime() - now.getTime()
	return delay >= 0 && delay < DAY_MS
}

/** Retention presets of the settings form, in days. */
export const RETENTION_PRESETS = [30, 90, 365]
export const RETENTION_CUSTOM = 'custom'
export const MIN_RETENTION_DAYS = 1
export const MAX_RETENTION_DAYS = 3650

export type RetentionChoice = string

/** The segment a retention shows: its preset, else "custom". */
export function retentionChoice(
	days: number | null | undefined,
): RetentionChoice {
	return days && RETENTION_PRESETS.includes(days)
		? String(days)
		: RETENTION_CUSTOM
}

/** A typed retention brought back between 1 day and 10 years, whole days. */
export function clampRetention(days: number): number {
	if (!Number.isFinite(days)) return MIN_RETENTION_DAYS
	return Math.min(
		MAX_RETENTION_DAYS,
		Math.max(MIN_RETENTION_DAYS, Math.round(days)),
	)
}
