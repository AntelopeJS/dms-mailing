import type { Condition, ConditionOperator } from '../types/mailing'
import { jsonText } from './guards'
import type { JsonObject, JsonValue } from './guards'
import { readPath } from './paths'

export const OPERATORS: ConditionOperator[] = [
	'truthy',
	'falsy',
	'eq',
	'ne',
	'gt',
	'lt',
]
export const OPERATORS_WITH_VALUE: ConditionOperator[] = [
	'eq',
	'ne',
	'gt',
	'lt',
]

const OPERATOR_LABEL_PREFIX = 'dms_mailing.editor.operators'
const EMPTY_VALUE_PLACEHOLDER = '…'

export type OperatorTranslator = (key: string) => string

export function describeCondition(
	condition: Condition,
	t: OperatorTranslator,
): string {
	const label = t(`${OPERATOR_LABEL_PREFIX}.${condition.operator}`)
	if (!OPERATORS_WITH_VALUE.includes(condition.operator))
		return `${condition.path} ${label}`
	return `${condition.path} ${label} ${condition.value || EMPTY_VALUE_PLACEHOLDER}`
}

type Evaluator = (actual: JsonValue | undefined, expected: string) => boolean

/** Whether a value is filled in: an empty list is not. */
const isFilled = (actual: JsonValue | undefined): boolean =>
	Array.isArray(actual) ? actual.length > 0 : Boolean(actual)

/** A value as a number; `NaN`, which no comparison passes, for a blank one. */
const numberOf = (actual: JsonValue | undefined): number =>
	jsonText(actual ?? '').trim() ? Number(actual) : Number.NaN

const EVALUATORS: Record<ConditionOperator, Evaluator> = {
	truthy: isFilled,
	falsy: (actual) => !isFilled(actual),
	eq: (actual, expected) => jsonText(actual) === expected,
	ne: (actual, expected) => jsonText(actual) !== expected,
	gt: (actual, expected) => numberOf(actual) > Number(expected),
	lt: (actual, expected) => numberOf(actual) < Number(expected),
}

/**
 * Evaluates a condition against a data set exactly like the backend engine
 * (`src/engine/conditions.ts`), so the editor's Data mode shows the branch a
 * real send takes.
 */
export function evaluateCondition(
	condition: Condition,
	data: JsonObject,
): boolean {
	const evaluate = EVALUATORS[condition.operator]
	return evaluate(readPath(data, condition.path), condition.value)
}
